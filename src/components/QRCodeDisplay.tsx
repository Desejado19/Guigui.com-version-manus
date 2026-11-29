import React, { useEffect, useState } from 'react';
import { toDataURL } from 'qrcode';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { QrCode, CheckCircle2, ShieldCheck, Copy, Download, Sparkles, X } from 'lucide-react';
import type { Language } from '../types';
import { formatDateTime, formatNumber, getTranslation } from '../utils/i18n';

interface QRCodeDisplayProps {
  code: string;
  qrToken: string;
  title: string;
  subtitle?: string;
  buyerName: string;
  buyerPhone: string;
  amountXOF: number;
  amountLabel?: 'qrAmountPaid' | 'qrUnitPrice';
  pinCode?: string;
  validUntil?: string;
  status?: 'pending' | 'redeemed' | 'valid' | 'used' | 'cancelled';
  onCopyCode?: () => void;
  onDownload?: () => void;
  purchaseReceipt?: boolean;
  /** Idioma do utilizador. Sem este valor o bilhete sai sempre em português. */
  currentLang?: Language;
  /** Quando presente, mostra o botão de fechar integrado no cabeçalho. */
  onClose?: () => void;
}

export const QRCodeDisplay: React.FC<QRCodeDisplayProps> = ({
  code,
  qrToken,
  title,
  subtitle,
  buyerName,
  buyerPhone,
  amountXOF,
  amountLabel = 'qrAmountPaid',
  pinCode,
  validUntil,
  status = 'pending',
  onCopyCode,
  onDownload,
  purchaseReceipt = false,
  currentLang = 'pt',
  onClose,
}) => {
  const t = (key: string, variables?: Record<string, string | number>) =>
    getTranslation(currentLang, key, variables);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrError, setQrError] = useState('');
  const isRedeemed = status === 'redeemed' || status === 'used';
  const isCancelled = status === 'cancelled';

  useEffect(() => {
    let cancelled = false;
    setQrDataUrl('');
    setQrError('');
    const qrPayload = `GUI-TICKET:v1:${qrToken}:${code}`;
    toDataURL(qrPayload, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 360,
      color: { dark: '#0B3B37', light: '#ffffff' },
    }).then((url: string) => {
      if (!cancelled) setQrDataUrl(url);
    }).catch((error: unknown) => {
      if (!cancelled) {
        console.error('Falha ao gerar QR Code do bilhete', error);
        setQrError(t('qrGenerationFailed'));
      }
    });
    return () => { cancelled = true; };
  }, [qrToken, code]);

  const downloadFile = (filename: string, content: BlobPart, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadCode = () => {
    const details = [
      'GUIGUI.COM - BILHETE DIGITAL',
      `${t('qrTxtEvent')}: ${title}`,
      subtitle ? `${t('qrTxtTicket')}: ${subtitle}` : '',
      `${t('qrTxtPurchaseCode')}: ${code}`,
      `${t('qrPin')}: ${pinCode || t('qrNotAvailable')}`,
      `${t('qrIdentifier')}: ${qrToken}`,
      `${t('qrClient')}: ${buyerName}`,
      `${t('qrContact')}: ${buyerPhone}`,
      `${t(amountLabel)}: ${formatNumber(amountXOF, currentLang)} XOF`,
      validUntil ? `${t('qrValidUntil')}: ${formatDateTime(validUntil, currentLang)}` : '',
      t('qrTxtPresent'),
    ].filter(Boolean).join('\n');
    downloadFile(`${code}-bilhete.txt`, details, 'text/plain;charset=utf-8');
    onDownload?.();
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const base64 = qrDataUrl.split(',')[1];
    const binary = atob(base64);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    downloadFile(`${code}-qrcode.png`, bytes, 'image/png');
    onDownload?.();
  };

  const handleDownloadPdf = async () => {
    if (!qrDataUrl) return;
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdf.embedFont(StandardFonts.HelveticaBold);
    const qrBytes = Uint8Array.from(atob(qrDataUrl.split(',')[1]), (character) => character.charCodeAt(0));
    const qrImage = await pdf.embedPng(qrBytes);
    page.drawText('GUIGUI.COM', { x: 48, y: 790, size: 22, font: boldFont, color: rgb(0.05, 0.2, 0.18) });
    page.drawText(t('qrPdfSubtitle'), { x: 48, y: 765, size: 12, font, color: rgb(0.25, 0.3, 0.35) });
    page.drawText(title, { x: 48, y: 710, size: 18, font: boldFont, maxWidth: 350 });
    if (subtitle) page.drawText(subtitle, { x: 48, y: 685, size: 12, font });
    [
      `${t('qrPdfBuyer')}: ${buyerName}`,
      `${t('qrContact')}: ${buyerPhone}`,
      `${t('qrPdfCode')}: ${code}`,
      `${t(amountLabel === 'qrUnitPrice' ? 'qrUnitPrice' : 'qrPdfValue')}: ${formatNumber(amountXOF, currentLang)} XOF`,
      validUntil ? `${t('qrPdfValidUntil')}: ${formatDateTime(validUntil, currentLang)}` : '',
    ].filter(Boolean).forEach((detail, index) => page.drawText(detail, { x: 48, y: 635 - index * 24, size: 11, font }));
    page.drawImage(qrImage, { x: 375, y: 470, width: 170, height: 170 });
    page.drawText(t('qrPdfPresent'), { x: 48, y: 120, size: 11, font });
    page.drawText(t('qrPdfFootnote'), { x: 48, y: 98, size: 9, font, color: rgb(0.35, 0.4, 0.45) });
    const bytes = await pdf.save();
    downloadFile(`${code}-bilhete.pdf`, bytes, 'application/pdf');
    onDownload?.();
  };

  const statusBadge = isCancelled ? (
    <span className="ticket-proof-status ticket-proof-status-cancelled inline-flex items-center gap-1 rounded-full bg-rose-500/25 px-2.5 py-1 text-[10px] font-bold text-rose-50 ring-1 ring-inset ring-rose-200/50">
      <ShieldCheck className="h-3.5 w-3.5" />
      <span>{t('qrCancelled')}</span>
    </span>
  ) : isRedeemed ? (
    <span className="ticket-proof-status ticket-proof-status-redeemed inline-flex items-center gap-1 rounded-full bg-emerald-300/25 px-2.5 py-1 text-[10px] font-bold text-emerald-50 ring-1 ring-inset ring-emerald-200/50">
      <CheckCircle2 className="h-3.5 w-3.5" />
      <span>{t('qrRedeemed')}</span>
    </span>
  ) : status === 'valid' ? (
    <span className="ticket-proof-status ticket-proof-status-valid inline-flex items-center gap-1 rounded-full bg-emerald-300/25 px-2.5 py-1 text-[10px] font-bold text-emerald-50 ring-1 ring-inset ring-emerald-200/50">
      <CheckCircle2 className="h-3.5 w-3.5" />
      <span>{t('qrValid')}</span>
    </span>
  ) : (
    <span className="ticket-proof-status ticket-proof-status-pending inline-flex items-center gap-1 rounded-full bg-amber-300/25 px-2.5 py-1 text-[10px] font-bold text-amber-50 ring-1 ring-inset ring-amber-200/50">
      <Sparkles className="h-3.5 w-3.5" />
      <span>{t('qrPending')}</span>
    </span>
  );

  return (
    <div className={`ticket-surface ticket-proof-card mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-emerald-900/10 bg-[#ffffff] text-left shadow-2xl shadow-emerald-950/20 dark:border-emerald-300/20 dark:bg-[#0b211d] ${purchaseReceipt ? 'ticket-receipt-purchase' : ''}`}>
      {/* Cabeçalho da marca */}
      <div className="ticket-proof-header relative overflow-hidden bg-[linear-gradient(135deg,#0f9d76_0%,#0d7a63_55%,#0b5d52_100%)] px-4 pb-4 pt-3.5 text-white">
        <div className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-emerald-300/25 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 -left-8 h-28 w-28 rounded-full bg-amber-300/25 blur-2xl" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-amber-300 via-amber-200/70 to-emerald-300/60" />

        <div className="relative flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-emerald-100">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
            <span>{t('qrHeader')}</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="-mr-1 -mt-1 shrink-0 rounded-full bg-white/15 p-1.5 text-white transition hover:bg-white/25"
              aria-label={t('close')}
              title={t('close')}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <h3 className="relative mt-1.5 text-base font-bold leading-snug text-white line-clamp-2">{title}</h3>
        {subtitle && <p className="ticket-proof-subtitle relative mt-0.5 truncate text-xs font-medium text-emerald-100/90">{subtitle}</p>}
        <div className="relative mt-2.5 flex">{statusBadge}</div>
      </div>

      <div className="ticket-proof-information space-y-3 p-4">
        {/* QR Code */}
        <div className="ticket-proof-qr rounded-2xl border border-emerald-100 bg-gradient-to-b from-emerald-50 to-white p-3 text-center dark:border-emerald-400/20 dark:from-emerald-400/10 dark:to-transparent">
          <div className="mx-auto w-fit rounded-2xl bg-[#ffffff] p-2 shadow-sm ring-1 ring-emerald-100 dark:ring-white/15">
            <div className="relative flex h-36 w-36 items-center justify-center rounded-xl bg-[#ffffff] p-1">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={t('qrAltText', { code })} className="h-full w-full object-contain" />
              ) : (
                <div className="flex h-full w-full items-center justify-center px-2 text-center text-[10px] font-bold text-slate-500">
                  {qrError || t('qrGenerating')}
                </div>
              )}
            </div>
          </div>
          <p className="ticket-proof-qr-label mt-2 break-all font-mono text-[10px] tracking-wider text-emerald-700 dark:text-emerald-200/80">
            {t('qrIdentifier')}: {qrToken}
          </p>
        </div>

        {/* Código único */}
        <div className="ticket-proof-code rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-center dark:border-amber-300/50 dark:bg-[#4a3a16]">
          <span className="ticket-proof-label block text-[9px] font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-200">{t('qrCodeLabel')}</span>
          <div className="mt-1 flex items-center justify-center gap-2">
            <span className="ticket-proof-code-value select-all break-all font-mono text-xl font-extrabold tracking-[0.16em] text-amber-900 dark:text-amber-50">{code}</span>
            {onCopyCode && (
              <button type="button" onClick={onCopyCode} className="rounded-lg border border-amber-300 bg-white p-1.5 text-amber-700 transition hover:bg-amber-100 dark:border-white/20 dark:bg-white/10 dark:text-amber-100 dark:hover:bg-white/20" title={t('qrCopyCode')} aria-label={t('qrCopyCode')}>
                <Copy className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {pinCode && (
          <div className="ticket-proof-pin rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-white/10 dark:bg-white/5">
            <div className="flex items-center justify-between gap-2">
              <span className="ticket-proof-label text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{t('qrPin')}</span>
              <span className="ticket-proof-pin-value font-mono text-base font-bold tracking-widest text-slate-900 dark:text-white">{pinCode}</span>
            </div>
          </div>
        )}

        {/* Dados do titular */}
        <div className="ticket-proof-details overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
          <div className="divide-y divide-slate-100 text-[11px] dark:divide-white/5">
            <div className="flex items-center justify-between gap-3 px-3 py-2"><span className="ticket-proof-muted shrink-0 font-medium text-slate-500 dark:text-slate-400">{t('qrClient')}:</span><span className="ticket-proof-value min-w-0 break-words text-right font-bold">{buyerName}</span></div>
            <div className="flex items-center justify-between gap-3 px-3 py-2"><span className="ticket-proof-muted shrink-0 font-medium text-slate-500 dark:text-slate-400">{t('qrContact')}:</span><span className="ticket-proof-value min-w-0 break-words text-right font-bold">{buyerPhone}</span></div>
            {validUntil && (
              <div className="flex items-center justify-between gap-3 px-3 py-2"><span className="ticket-proof-muted shrink-0 font-medium text-slate-500 dark:text-slate-400">{t('qrValidUntil')}:</span><span className="ticket-proof-value min-w-0 break-words text-right font-bold">{formatDateTime(validUntil, currentLang)}</span></div>
            )}
          </div>
          <div className="ticket-proof-total flex items-center justify-between gap-3 border-t border-emerald-200/70 bg-emerald-50 px-3 py-2 dark:border-emerald-400/30 dark:bg-emerald-500/20">
            <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200">{t(amountLabel)}:</span>
            <span className="font-mono text-sm font-extrabold text-emerald-900 dark:text-emerald-100">{formatNumber(amountXOF, currentLang)} XOF</span>
          </div>
        </div>

        {/* Ações */}
        <div className="ticket-proof-actions grid grid-cols-3 gap-2">
          <button type="button" onClick={handleDownloadCode} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-2 py-2 text-[10px] font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-300/20 dark:bg-emerald-400/10 dark:text-emerald-100 dark:hover:bg-emerald-400/20" title={t('qrDownloadTicketTitle')}>
            <Download className="h-3.5 w-3.5 shrink-0" />{t('qrDownloadTicket')}
          </button>
          <button type="button" onClick={handleDownloadQr} disabled={!qrDataUrl} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-2 py-2 text-[10px] font-bold text-white shadow-sm shadow-emerald-900/20 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50" title={t('qrDownloadQrTitle')}>
            <QrCode className="h-3.5 w-3.5 shrink-0" />{t('qrDownloadQr')}
          </button>
          <button type="button" onClick={() => void handleDownloadPdf()} disabled={!qrDataUrl} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-2 text-[10px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10" title={t('qrDownloadPdfTitle')}>
            <Download className="h-3.5 w-3.5 shrink-0" />{t('qrDownloadPdf')}
          </button>
        </div>

        <p className="flex items-start gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-[10px] leading-snug text-slate-500 dark:bg-white/5 dark:text-slate-400">
          <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0 text-emerald-500" />
          <span className="italic">{t('qrSingleUse')}</span>
        </p>
      </div>
    </div>
  );
};
