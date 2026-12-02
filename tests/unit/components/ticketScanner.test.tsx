// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import QRCode from 'qrcode';
import { TicketScannerView } from '../../../src/components/TicketScannerView';
import { INITIAL_EVENTS } from '../../../src/data/initialData';
import type { PurchaseOrder } from '../../../src/types';

const event = INITIAL_EVENTS[0];

const baseOrder: PurchaseOrder = {
  id: 'order-1',
  orderCode: 'GUI-2026-EVT-000458',
  qrToken: 'QR-GUI-DEMO-001',
  businessId: event.businessId || 'biz-1',
  businessName: event.organizerName,
  buyerId: 'usr-1',
  eventId: event.id,
  ticketPin: '4829',
  customerName: 'Carlos Domingos',
  customerPhone: '+2459550000',
  itemType: 'ticket',
  itemTitle: 'VIP (15.000 XOF)',
  quantity: 1,
  totalPriceXOF: 15000,
  paymentMethod: 'orange_money',
  purchasedAt: '2026-01-01T08:00:00.000Z',
  status: 'pending',
};

const renderScanner = (orders: PurchaseOrder[] = [baseOrder], responses: unknown[] = [{ authorized: true }]) => {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => ({ ok: true, json: async () => responses.shift() ?? { authorized: true } }) as unknown as Response);
  vi.stubGlobal('fetch', fetchMock);
  const onValidatePurchaseOrder = vi.fn();
  render(
    <TicketScannerView
      events={INITIAL_EVENTS}
      currentLang="pt"
      purchaseOrders={orders}
      onValidatePurchaseOrder={onValidatePurchaseOrder}
    />,
  );
  return { fetchMock, onValidatePurchaseOrder };
};

const authenticate = async () => {
  await userEvent.type(screen.getByPlaceholderText('••••••••'), 'PORTA2026');
  await userEvent.click(screen.getByRole('button', { name: /Abrir Scanner do Evento/ }));
  await screen.findByText('Sessão Ativa de Portaria');
};

const validateByCode = async (code: string) => {
  await userEvent.type(screen.getByPlaceholderText('Ex: GUI-2026-EVT-000458 ou PIN...'), code);
  await userEvent.click(screen.getByRole('button', { name: 'Validar' }));
};

/** Gera um frame RGBA nítido com um QR real, como o que chega da câmara. */
function qrFrame(text: string, width = 320, height = 240) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const size = qr.modules.size;
  const scale = 5;
  const offsetX = Math.floor((width - size * scale) / 2);
  const offsetY = Math.floor((height - size * scale) / 2);
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!qr.modules.data[y * size + x]) continue;
      for (let py = 0; py < scale; py += 1) {
        for (let px = 0; px < scale; px += 1) {
          const index = ((offsetY + y * scale + py) * width + offsetX + x * scale + px) * 4;
          data[index] = 0;
          data[index + 1] = 0;
          data[index + 2] = 0;
        }
      }
    }
  }
  return { data, width, height };
}

describe('TicketScannerView', () => {
  beforeEach(() => {
    vi.stubGlobal('alert', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders the door login card and blocks short door codes', async () => {
    const { fetchMock } = renderScanner();
    expect(screen.getByText('Módulo 4: Scanner de Portaria')).toBeTruthy();
    expect(screen.getByText('Validação de Entradas & Bilhetes')).toBeTruthy();
    expect(screen.getByText(/Código único da portaria Guigui\.com/)).toBeTruthy();

    await userEvent.type(screen.getByPlaceholderText('••••••••'), '12');
    await userEvent.click(screen.getByRole('button', { name: /Abrir Scanner do Evento/ }));
    expect(alert).toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText('Sessão Ativa de Portaria')).toBeNull();
  });

  it('authenticates the door staff and exposes the entry history', async () => {
    const { fetchMock } = renderScanner();
    await authenticate();
    expect(fetchMock).toHaveBeenCalledWith('/api/tickets/scanner-auth', expect.objectContaining({ method: 'POST' }));
    expect(screen.getByText('Pessoas Presentes')).toBeTruthy();
    expect(screen.getByText('Histórico de Entradas em Tempo Real')).toBeTruthy();
    expect(document.querySelectorAll('table tbody tr').length).toBeGreaterThanOrEqual(3);
  });

  it('validates a locally issued ticket and shows the approval banner', async () => {
    const { onValidatePurchaseOrder } = renderScanner();
    await authenticate();
    await validateByCode('GUI-2026-EVT-000458');
    expect(await screen.findByText('BILHETE VÁLIDO')).toBeTruthy();
    expect(onValidatePurchaseOrder).toHaveBeenCalledWith('order-1', 'PORTA2026');
    expect(document.querySelectorAll('table tbody tr').length).toBeGreaterThanOrEqual(4);
  });

  it('warns when an already redeemed ticket is scanned again', async () => {
    renderScanner([{ ...baseOrder, status: 'redeemed', redeemedAt: '2026-01-01T09:00:00.000Z' }]);
    await authenticate();
    await validateByCode('GUI-2026-EVT-000458');
    expect(await screen.findByText('BILHETE JÁ UTILIZADO')).toBeTruthy();
  });

  it('shows the invalid banner when the server rejects the code', async () => {
    const { fetchMock } = renderScanner([], [{ authorized: true }, { valid: false, status: 'invalid', message: 'Código inexistente.' }]);
    await authenticate();
    await validateByCode('INV-CODE-999');
    expect(await screen.findByText('BILHETE INVÁLIDO')).toBeTruthy();
    expect(fetchMock).toHaveBeenLastCalledWith('/api/tickets/validate', expect.objectContaining({ method: 'POST' }));
  });

  it('descodifica o QR da câmara e valida o bilhete na API online', async () => {
    const code = 'AFR-TICKET-CAM-001';
    const frame = qrFrame(`GUI-TICKET:v1:token-${event.id}-001:${code}`);
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({
      drawImage: vi.fn(),
      getImageData: () => frame,
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext);
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [] }) as unknown as MediaStream);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => setTimeout(() => callback(Date.now()), 0));
    vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);

    const { fetchMock } = renderScanner([], [
      { authorized: true },
      { valid: true, status: 'success', ticket: { ticketCode: code, buyerName: 'Comprador Câmara', ticketTypeName: 'Entrada' } },
    ]);
    await authenticate();

    await userEvent.click(screen.getByRole('button', { name: /Ligar Câmera e Ler QR/ }));

    // O <video> só existe depois de a câmara ficar activa.
    const video = await waitFor(() => {
      const element = document.querySelector('video') as HTMLVideoElement | null;
      expect(element).toBeTruthy();
      return element as HTMLVideoElement;
    });
    Object.defineProperties(video, {
      readyState: { configurable: true, value: 4 },
      videoWidth: { configurable: true, value: frame.width },
      videoHeight: { configurable: true, value: frame.height },
    });

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      '/api/tickets/validate',
      expect.objectContaining({ method: 'POST' }),
    ));
    const validationCall = fetchMock.mock.calls.find(([url]) => url === '/api/tickets/validate');
    const validationBody = JSON.parse(String(validationCall?.[1]?.body));
    expect(validationBody.codeOrToken).toBe(code);
    expect(validationBody.eventId).toBe(event.id);
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    expect(getContext).toHaveBeenCalled();
  });
});
