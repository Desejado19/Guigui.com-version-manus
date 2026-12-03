#!/usr/bin/env tsx
/**
 * Visualizador local, somente leitura, da base de dados configurada em
 * DATABASE_URL. Serve uma página em 127.0.0.1 com a lista de tabelas e as
 * linhas paginadas. A sessão é marcada `default_transaction_read_only` e cada
 * consulta tem statement_timeout, por isso não há escritas nem locks longos.
 *
 * Uso: npm run db:view   (porta DB_INSPECTOR_PORT, por omissão 5599)
 */
import 'dotenv/config';
import express from 'express';
import { Client } from 'pg';

const PORT = Number(process.env.DB_INSPECTOR_PORT || 5599);
const HOST = '127.0.0.1';
const connectionString = process.env.DATABASE_URL?.trim();

if (!connectionString) {
  console.error('DATABASE_URL não configurada.');
  process.exit(2);
}

const client = new Client({ connectionString });
await client.connect();
await client.query('SET default_transaction_read_only = on');
await client.query("SET statement_timeout = '10s'");

type TableInfo = { name: string; rows: number };

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

async function listTables(): Promise<TableInfo[]> {
  const { rows } = await client.query<{ relname: string }>(
    `SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' ORDER BY c.relname`,
  );
  const tables: TableInfo[] = [];
  for (const { relname } of rows) {
    try {
      const count = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${quote(relname)}`);
      tables.push({ name: relname, rows: count.rows[0]?.n ?? 0 });
    } catch {
      tables.push({ name: relname, rows: -1 });
    }
  }
  return tables;
}

const app = express();

app.get('/api/tables', async (_req, res) => {
  try {
    res.json(await listTables());
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'erro' });
  }
});

app.get('/api/tables/:name', async (req, res) => {
  const name = req.params.name;
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  try {
    const exists = await client.query(
      `SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = $1`,
      [name],
    );
    if (exists.rowCount === 0) {
      res.status(404).json({ error: 'Tabela não encontrada.' });
      return;
    }
    const ident = quote(name);
    const total = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${ident}`);
    const data = await client.query(`SELECT * FROM ${ident} LIMIT $1 OFFSET $2`, [limit, offset]);
    res.json({
      name,
      total: total.rows[0]?.n ?? 0,
      limit,
      offset,
      columns: data.fields.map((field) => ({ name: field.name, type: field.dataTypeID })),
      rows: data.rows,
    });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'erro' });
  }
});

app.get('/', (_req, res) => {
  res.type('html').send(`<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><title>BD Guigui.com</title>
<style>
  :root{color-scheme:dark}*{box-sizing:border-box}
  body{margin:0;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:#0b1120;color:#e2e8f0;display:flex;height:100vh}
  aside{width:290px;min-width:220px;border-right:1px solid #1e293b;display:flex;flex-direction:column}
  aside header{padding:12px 14px;border-bottom:1px solid #1e293b;font-weight:700;color:#7dd3fc}
  #search{width:100%;padding:9px 14px;border:0;border-bottom:1px solid #1e293b;background:#0f172a;color:#e2e8f0;outline:none}
  #tables{overflow:auto;flex:1}
  #tables button{display:flex;justify-content:space-between;gap:8px;width:100%;padding:7px 14px;background:none;border:0;color:#cbd5e1;font:inherit;text-align:left;cursor:pointer}
  #tables button:hover,#tables button.active{background:#1e293b;color:#fff}
  #tables .n{color:#64748b}
  main{flex:1;display:flex;flex-direction:column;min-width:0}
  main header{padding:12px 16px;border-bottom:1px solid #1e293b;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
  main h1{font-size:14px;margin:0;color:#7dd3fc}
  main .meta{color:#64748b}
  button.page{background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:4px 10px;cursor:pointer;font:inherit}
  button.page:disabled{opacity:.4;cursor:default}
  #grid{overflow:auto;flex:1}
  table{border-collapse:collapse;width:max-content;min-width:100%}
  th,td{border-bottom:1px solid #1e293b;border-right:1px solid #16213a;padding:5px 9px;text-align:left;vertical-align:top;max-width:420px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  th{position:sticky;top:0;background:#111c33;color:#93c5fd;font-weight:600}
  td{color:#cbd5e1}
  td.null{color:#475569;font-style:italic}
  #empty{padding:30px;color:#64748b}
</style></head>
<body>
<aside><header>Guigui.com · base de dados</header><input id="search" placeholder="filtrar tabelas…"/>
<div id="tables"></div></aside>
<main><header><h1 id="title">Escolhe uma tabela</h1><span class="meta" id="meta"></span>
<button class="page" id="prev">← anterior</button><button class="page" id="next">seguinte →</button></header>
<div id="grid"><div id="empty">Somente leitura · 50 linhas por página · estado actual da base.</div></div></main>
<script>
let tables=[], current=null, offset=0, limit=50, total=0;
const $=(id)=>document.getElementById(id);
function esc(s){return String(s).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));}
function cell(v){ if(v===null) return '<td class="null">NULL</td>';
  const s=typeof v==='object'?JSON.stringify(v):String(v);
  return '<td title="'+esc(s).replace(/"/g,'&quot;')+'">'+esc(s)+'</td>'; }
async function loadTables(){
  tables=await (await fetch('/api/tables')).json();
  renderTables();
}
function renderTables(){
  const q=$('search').value.toLowerCase();
  $('tables').innerHTML=tables.filter(t=>t.name.includes(q)).map(t=>
    '<button data-t="'+t.name+'" class="'+(current===t.name?'active':'')+'"><span>'+t.name+'</span><span class="n">'+(t.rows<0?'?':t.rows)+'</span></button>').join('');
  [...$('tables').querySelectorAll('button')].forEach(b=>b.onclick=()=>openTable(b.dataset.t));
}
async function openTable(name){
  current=name; offset=0; renderTables(); $('title').textContent=name;
  await loadRows();
}
async function loadRows(){
  const r=await (await fetch('/api/tables/'+encodeURIComponent(current)+'?limit='+limit+'&offset='+offset)).json();
  if(r.error){$('grid').innerHTML='<div id="empty">'+esc(r.error)+'</div>';return;}
  total=r.total;
  $('meta').textContent=total+' linha(s) · offset '+offset;
  $('prev').disabled=offset<=0; $('next').disabled=offset+limit>=total;
  const head='<tr>'+r.columns.map(c=>'<th>'+esc(c.name)+'</th>').join('')+'</tr>';
  const body=r.rows.map(row=>'<tr>'+r.columns.map(c=>cell(row[c.name])).join('')+'</tr>').join('');
  $('grid').innerHTML='<table><thead>'+head+'</thead><tbody>'+body+'</tbody></table>';
}
$('search').oninput=renderTables;
$('prev').onclick=()=>{offset=Math.max(0,offset-limit);loadRows();};
$('next').onclick=()=>{offset+=limit;loadRows();};
loadTables();
</script></body></html>`);
});

app.listen(PORT, HOST, () => {
  console.log(`[db:view] http://${HOST}:${PORT} (somente leitura)`);
});
