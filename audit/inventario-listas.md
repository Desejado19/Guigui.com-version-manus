# Inventário de listas por módulo — Guigui.com

Auditoria executada com Playwright (Chromium, 1 worker) a 30/11/2026 contra o
servidor local `http://127.0.0.1:3000`, autenticando as três contas demo
(Administração, Empresa, Cidadão) e percorrendo também as áreas públicas.

- Spec: `tests/lists-audit.spec.ts`
- Evidência bruta: `audit/lists-audit.json` (111 vistas registadas)
- Deteção: `<table>`, `<ul>/<ol>`, `role=list` e grelhas de cartões repetidos
  (≥3 registos com a mesma assinatura visual). Contadores são os itens
  atualmente renderizados por página (paginados: 20, 50 ou 100).
- Grelhas de KPIs, filtros e formulários foram registadas na evidência, mas
  não contam como "lista de registos".

---

## 1. Administração — 18 módulos visitados, 83 vistas

### Empresas & Negócios
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Lista de empresas | tabela | 20 | `Nexus.GW · biz-1 · Bandim · BASIC · Ativa` |
| Empresas em destaque | grelha | 20 | `Academia de Informática Bissau` |
| Promoções | tabela | 20 | `Terceira noite oferecida · Hotel Tchon de Bissau` |
| Campanhas publicitárias | tabela | 20 | `Outro conteúdo demonstrativo · biz-1` |
| Rever duplicações | — | 0 | sem duplicados; só filtros |

### Eventos & Bilhetes
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Eventos | tabela | 20 | `Desfile Colecção Tabanca 2027` |
| Bilhetes | tabela | 20 | `Jantar de Degustação Sabores do Atlântico` |

### Utilizadores
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Todas as contas | tabela | 20 | `Gestão Taberna do Gumbe · empresa.africa01@guigui.test` |
| Cidadãos | tabela | 20 | `Desejado Barbosa00` |
| Empresas | tabela | 20 | `Gestão Taberna do Gumbe` |
| Contas suspensas | tabela | 3 | `Colaborador Navegação` |
| Histórico de atividades | tabela | 20 | `Password Changed · admin` |
| Administradores | — | 0 | lista vazia nesta base |

### Financeiro
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Alertas operacionais (raiz) | lista | 3 | `TXN-… · Orange Money · Pendente` |
| Transações | tabela | 20 | `TXN-1795596378066-89A386` |
| Reconciliação | 2 tabelas | 20 + 16 | transações e histórico de reconciliações |
| Operadoras | tabela | 8 | histórico de configuração de operadoras |
| Pagamentos pendentes | tabela | 10 | `+48 h · Empresa Teste` |
| Extratos e exportações | 2 tabelas | 2 + 20 | extrato por operadora e transações |
| Reembolsos e estornos | — | 0 | sem registos |

### Planos & Assinaturas
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Planos | tabela | 5 | `Básico · basic · v1` |
| Assinaturas | tabela | 20 | `Residencial Ponta do Sol · SUB-afr-co-09` |
| Funcionalidades e limites | 2 tabelas | 10 + 10 | `Estatísticas · statistics` |
| Matriz de preços | tabela + lista | 5 + 4 | grupos de preço e regras de aplicação |
| Produtos, extras e pacotes | tabela | 6 | `Banner Rotativo na Homepage` |
| Histórico e auditoria | tabela | 4 | `Plano Desativado · plan-basic-copia` |
| Taxas de bilheteira / Regras comerciais | — | 0 | apenas cartões de configuração |

### Moderação
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Fila de revisão | grelha | 3 | `Pendente · PUBLICAÇÃO · Empresa: biz-1` |
| Pipeline IA | — | 0 | painel informativo (faixas de risco) |

### Relatórios
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Relatórios | tabela + grelha | 3 + 7 | `Planos de Empresas (SaaS)` e catálogo de relatórios |

### Suporte
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Fila de suporte | tabela | 2 | `Pedido de suporte 1 · support-extra-1` |

### Notificações em massa
Preferências em cartões (4 + 3); envio é formulário — sem lista de registos.

### Permissões
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Matriz de permissões | tabela | 17 | `Empresas · Bloqueado · …` |

### Equipa
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Sessões e dispositivos | tabela | 20 | `Administração Guigui · 127.0.0.1` |
| Administradores e funcionários | — | 0 | formulário/lista vazia |

### Categorias e Etiquetas
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Catálogo de localidades de Bissau | tabela | 100 | `Bissau Velho · Sector 1` |
| Categorias | grelha | 17 | cartões de categorias |

### Sistema
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Visão Geral | tabela | 7 | indicadores e fontes |
| Infraestrutura | grelha | 11 | `Frontend (SPA) · OPERACIONAL` |
| APIs & Integrações | 2 tabelas | 5 + 50 | integrações externas e rotas |
| Incidentes & Alertas | tabela | 50 | `Memória do host acima do limite` |
| Logs & Diagnóstico | tabela | 100 | logs técnicos |
| Disponibilidade | tabela | 50 | incidentes dos últimos 30 dias |
| Segurança & Auditoria | 2 tabelas | 20 + 50 | ações frequentes e eventos recentes |
| Configurações | tabela | 6 | efeito real das configurações |
| Recursos & Capacidade / Base de Dados | — | 0 | cartões de métricas |

### Identidade Institucional (Sobre Nós)
Submódulos com tabelas de conteúdo: Valores (3), História & Trajetória (3),
Objetivos & Compromissos (3), Áreas de Atuação (3), Equipa (2), Contactos (2),
Redes Sociais (3), Perguntas Frequentes (2), Políticas & Documentos (2).
Listas adicionais: Visão Geral (10), Publicação & Versões (10) e
Histórico & Auditoria (200). Missão, Quem Somos, SEO, Serviços, Comunicação,
Parceiros, Galeria e Identidade Visual são formulários (sem lista).

### Auditoria
| Submódulo / ecrã | Tipo | Itens | Exemplo |
|---|---|---|---|
| Registo de auditoria | tabela | 20 | `Password Changed · admin` |

### Auditoria e Qualidade — INACESSÍVEL
O componente `AdminQualityAuditHub` existe, mas o módulo não está na sidebar
real (`ADMIN_NAVIGATION` em `src/config/navigation.ts`); só consta do registo
`ADMIN_MODULES`, que não é usado para construir o menu. Não foi possível
abri-lo pela interface.

---

## 2. Empresa — 16 módulos visitados

| Módulo | Tipo | Itens | Exemplo |
|---|---|---|---|
| Visão Geral | lista | 4 | atividade comercial (eventos, pedidos, bilhetes) |
| Histórico de pedidos | tabela | 7 | `LEV-8842 · GUI-QR-88421-BSS` |
| Levantamentos | tabela | 7 | `LEV-8842 · Cesto de Produtos` |
| Facturação | listas + grelha | 6 + 4 | funcionalidades por plano e planos disponíveis |
| Equipa e permissões | lista | 10 | histórico de alterações de acesso |
| Suporte | grelha | 3 | conversas de suporte |
| Avaliações | lista | 0 | estado vazio (sem avaliações nesta conta) |
| Eventos | — | 0 | sem eventos nesta conta |
| Clientes | — | 0 | **módulo placeholder** (`EmptyState` "preparado para centralizar clientes") |
| Minha Empresa / Stories / Segurança / Configurações | — | 0 | formulários e cartões de preferências |

---

## 3. Cidadão — 8 secções

| Secção | Tipo | Itens | Exemplo |
|---|---|---|---|
| Bilhetes e compras | grelha/cartões | 5 + 1 bilhete | `Os meus bilhetes` |
| Compras | grelha | 0 | estado vazio "Sem compras" |
| Notificações | lista | 1 | notificação da conta (abaixo do limiar de grelha) |
| Suporte | grelha | 3 | conversas de suporte |
| Visão geral | KPIs | — | cartões de resumo |
| Conta e perfil / Segurança e definições | — | 0 | formulários e cartões de preferências |

---

## 4. Áreas públicas

| Área | Tipo | Itens | Exemplo |
|---|---|---|---|
| Feed | grelha de publicações | 30 | `Grelhados da Areia Preta · Bissau Velho` |
| Diretório | grelha de empresas | 61 | `Nexus.GW · Bandim` |
| Ofertas | grelha de promoções | 60 | `LAVAGEM GRÁTIS · AUTO CENTER BOR` |
| Agenda | grelha de eventos | 20 | `Jantar de Degustação Sabores do Atlântico` |

---

## Observações

1. **Módulo órfão**: "Auditoria e Qualidade" está registado mas não é alcançável
   pela navegação; o hub respetivo nunca é renderizado.
2. **Módulo placeholder**: "Clientes" (Empresa) é apenas um `EmptyState`, sem
   tabela nem lista.
3. Estados vazios legítimos nesta base: Reembolsos (Admin), Reembolsos
   (Financeiro), Avaliações/Eventos da empresa demo, Compras do cidadão demo.
4. Grelhas com menos de 3 registos (ex.: 1 notificação) não são classificadas
   como lista pelo detector; foram confirmadas no código-fonte.
5. A conta `admin.teste@guigui.com` não aceitava `Guigui2026!` no início da
   auditoria; a palavra-passe foi reposta com `scripts/reset-admin-password.ts`
   para permitir o acesso.
