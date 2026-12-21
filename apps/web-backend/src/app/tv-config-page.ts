import type { Express } from 'express';

const TV_CONFIG_HTML = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>IPTVnator TV · Painel de Configuração</title>
<style>
  :root {
    --bg: #141414;
    --surface: #1f1f1f;
    --control: #2b2b2b;
    --line: #333333;
    --text: #ffffff;
    --muted: #b3b3b3;
    --accent: #e50914;
    --accent-hover: #f40612;
    --ok: #22c55e;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, 'Helvetica Neue', 'Segoe UI', Arial, sans-serif;
    line-height: 1.45;
  }
  .wrap { max-width: 960px; margin: 0 auto; padding: 28px 20px 64px; }
  header {
    display: flex; align-items: center; justify-content: space-between;
    flex-wrap: wrap; gap: 16px; margin-bottom: 28px;
    border-bottom: 1px solid var(--line); padding-bottom: 18px;
  }
  .brand { font-size: 26px; font-weight: 900; letter-spacing: -0.03em; }
  .brand span { color: var(--accent); }
  .brand small { display: block; font-size: 12px; color: var(--muted); font-weight: 600; letter-spacing: 0.12em; }
  .pill-link {
    color: var(--text); text-decoration: none; background: var(--control);
    padding: 8px 16px; border-radius: 999px; font-size: 14px; font-weight: 600;
  }
  .pill-link:hover { background: #3b3b3b; }
  .card {
    background: var(--surface); border: 1px solid var(--line);
    border-radius: 12px; padding: 22px; margin-bottom: 20px;
  }
  h2 { margin: 0 0 6px; font-size: 19px; font-weight: 700; }
  .sub { margin: 0 0 18px; color: var(--muted); font-size: 14px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
  label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--muted); font-weight: 600; }
  input, select, textarea {
    background: var(--bg); color: var(--text); border: 1px solid var(--line);
    border-radius: 8px; padding: 10px 12px; font-size: 15px; font-family: inherit;
  }
  input:focus, select:focus, textarea:focus { outline: 2px solid #fff; border-color: transparent; }
  .checks { display: flex; flex-wrap: wrap; gap: 18px; margin-top: 14px; }
  .check { flex-direction: row; align-items: center; gap: 8px; color: var(--text); cursor: pointer; font-size: 14px; }
  .check input { width: 18px; height: 18px; accent-color: var(--accent); }
  .row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-top: 18px; }
  button {
    border: 0; border-radius: 8px; padding: 11px 20px; font-size: 14px; font-weight: 700;
    cursor: pointer; background: var(--control); color: var(--text);
  }
  button.primary { background: var(--accent); color: #fff; }
  button.primary:hover { background: var(--accent-hover); }
  button:disabled { opacity: 0.5; cursor: default; }
  .status { font-size: 14px; color: var(--muted); }
  .status.ok { color: var(--ok); }
  .status.err { color: #f87171; }
  .list { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 16px; }
  .chip {
    display: inline-flex; align-items: center; gap: 8px; background: var(--bg);
    border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px; font-size: 14px;
  }
  .dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 14px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); }
  th { color: var(--muted); font-weight: 600; }
  .hidden { display: none; }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">ip<span>tv</span>nator <small>TV EDITION · PAINEL DE CONFIGURAÇÃO</small></div>
    <div class="row" style="margin-top:0">
      <a class="pill-link" style="background:var(--accent)" href="/tv/">▶ Abrir Interface Netflix TV</a>
      <a class="pill-link" href="/">← PWA Web Clássico</a>
    </div>
  </header>

  <section class="card" id="authCard">
    <h2>Autenticação do Servidor</h2>
    <p class="sub">Informe o <code>IPTVNATOR_ACCESS_TOKEN</code> do seu backend para sincronizar configurações com a TV Samsung.</p>
    <div class="row" style="margin-top:0">
      <input id="tokenInput" type="password" placeholder="Cole seu access token" style="flex:1;min-width:240px" />
      <button class="primary" id="connectBtn">Conectar</button>
      <span id="authStatus" class="status"></span>
    </div>
  </section>

  <div id="panel" class="hidden">
    <section class="card">
      <h2>Configurações da TV (Sync Automático)</h2>
      <p class="sub">Tudo salvo aqui é aplicado automaticamente na sua Samsung TV ao abrir ou sincronizar o IPTVnator.</p>
      <div class="grid">
        <label>Idioma da interface
          <select id="language">
            <option value="pt-BR">Português (Brasil)</option>
            <option value="en">English</option>
          </select>
        </label>
        <label>Estilo da tela inicial
          <select id="layout">
            <option value="cinema">Cinema (Hero grande)</option>
            <option value="shelf">Vitrine (Compacto)</option>
          </select>
        </label>
        <label>Engine de vídeo (Samsung TV)
          <select id="playerEngine">
            <option value="auto">Auto (prefere Samsung AVPlay)</option>
            <option value="avplay">Samsung AVPlay</option>
            <option value="html5">HTML5 &lt;video&gt;</option>
          </select>
        </label>
        <label>Tamanho do buffer (AVPlay)
          <select id="avplayBufferSeconds">
            <option value="2">Baixo · 2s (zap rápido)</option>
            <option value="5">Médio · 5s (recomendado)</option>
            <option value="10">Alto · 10s (anti-travamento)</option>
          </select>
        </label>
        <label>Perfil da lista (performance)
          <select id="listProfile">
            <option value="optimized">Otimizada (remove SD/ruído/+18)</option>
            <option value="full">Completa (todas as categorias)</option>
          </select>
        </label>
        <label>Formato de stream ao vivo
          <select id="liveFormat">
            <option value="auto">Auto (prioriza HLS .m3u8)</option>
            <option value="m3u8">HLS (.m3u8) · Mais estável</option>
            <option value="ts">MPEG-TS (.ts) · Zap rápido</option>
          </select>
        </label>
      </div>

      <div class="checks">
        <label class="check"><input type="checkbox" id="epg" /> Mostrar guia de TV (EPG)</label>
        <label class="check"><input type="checkbox" id="seriesAutoplay" /> Autoplay próximo episódio</label>
        <label class="check"><input type="checkbox" id="playerUpNextCard" /> Cartão "A seguir"</label>
        <label class="check"><input type="checkbox" id="autoSelectLastProfile" /> Entrar direto no último perfil ao abrir a TV</label>
      </div>

      <hr style="border:0;border-top:1px solid var(--line);margin:20px 0" />
      <h2 style="font-size:16px">TMDB &amp; Notas (IMDb / Rotten Tomatoes / Metacritic)</h2>
      <div class="grid" style="margin-top:12px">
        <label>Chave API do TMDB (v3 ou Read Access Token)
          <input id="tmdbApiKey" type="text" placeholder="Cole sua chave TMDB aqui" autocomplete="off" />
        </label>
        <label>Idioma dos metadados TMDB
          <select id="tmdbLanguage">
            <option value="pt-BR">Português (pt-BR)</option>
            <option value="en">English (en)</option>
          </select>
        </label>
        <label>Chave OMDb API (IMDb · Rotten Tomatoes · Metacritic)
          <input id="omdbApiKey" type="text" placeholder="Opcional (omdbapi.com)" autocomplete="off" />
        </label>
      </div>
      <div class="checks">
        <label class="check"><input type="checkbox" id="tmdbEnabled" /> Ativar metadados TMDB</label>
      </div>

      <hr style="border:0;border-top:1px solid var(--line);margin:20px 0" />
      <h2 style="font-size:16px">Personalização Visual (Ligar / Desligar Melhorias)</h2>
      <p class="sub" style="margin-top:4px">Ative ou desative cada melhoria visual da interface Netflix/Nuvio — sincroniza automaticamente com Web, Samsung TV e LG TV.</p>
      <div class="grid">
        <label>Tema de fundo
          <select id="uiTheme">
            <option value="oled">OLED Profundo (#0d0d0d)</option>
            <option value="cinema">Cinema Clássico (#141414)</option>
          </select>
        </label>
        <label>Cor de destaque
          <select id="uiAccent">
            <option value="#e50914">Netflix Vermelho (#e50914)</option>
            <option value="#f59e0b">Ouro Cinema (#f59e0b)</option>
            <option value="#3b82f6">Azul Ártico (#3b82f6)</option>
            <option value="#10b981">Esmeralda (#10b981)</option>
            <option value="#8b5cf6">Violeta (#8b5cf6)</option>
          </select>
        </label>
      </div>
      <div class="checks">
        <label class="check"><input type="checkbox" id="uiFloatingSidebar" checked /> Sidebar flutuante em vidro</label>
        <label class="check"><input type="checkbox" id="uiTopNav" checked /> Abas superiores (Início / TV / Filmes / Séries)</label>
        <label class="check"><input type="checkbox" id="uiHeroBillboard" checked /> Hero Billboard em destaque</label>
        <label class="check"><input type="checkbox" id="uiPosterRatings" checked /> Notas IMDb / RT / MC nos pôsteres</label>
        <label class="check"><input type="checkbox" id="uiUnifyVariants" checked /> Unificar versões (4K / Dublado / Legendado)</label>
        <label class="check"><input type="checkbox" id="uiWidescreenResume" checked /> Cards 16:9 no Continue Assistindo</label>
      </div>

      <div class="row">
        <button class="primary" id="saveSettingsBtn">Salvar e Sincronizar com a TV</button>
        <span id="saveStatus" class="status"></span>
      </div>
    </section>

    <section class="card">
      <h2>Perfis da Família</h2>
      <p class="sub">Perfis disponíveis na tela "Quem está assistindo?" da TV.</p>
      <div id="profilesList" class="list"></div>
      <div class="grid">
        <label>Nome do novo perfil
          <input id="profileName" type="text" placeholder="Ex.: Kids, Sala, Convidados" />
        </label>
        <label>Cor do avatar
          <input id="profileColor" type="color" value="#e50914" style="height:42px;padding:4px" />
        </label>
        <label>PIN (opcional, 4 dígitos)
          <input id="profilePin" type="password" inputmode="numeric" maxlength="8" placeholder="Opcional" />
        </label>
      </div>
      <div class="checks">
        <label class="check"><input type="checkbox" id="profileKids" /> Perfil Kids</label>
      </div>
      <div class="row">
        <button id="addProfileBtn">Criar perfil</button>
        <span id="profileStatus" class="status"></span>
      </div>
    </section>

    <section class="card">
      <h2>Calendário de Séries (Trakt.tv)</h2>
      <p class="sub">Crie um app gratuito em <a style="color:#fff" target="_blank" href="https://trakt.tv/oauth/applications/new">trakt.tv/oauth/applications/new</a> (Redirect URI: <code>urn:ietf:wg:oauth:2.0:oob</code>), cole o Client ID e Client Secret abaixo e clique em Conectar.</p>
      <div class="grid" style="margin-bottom:14px">
        <label>Trakt Client ID
          <input id="traktClientId" type="text" placeholder="Cole seu Trakt Client ID" autocomplete="off" />
        </label>
        <label>Trakt Client Secret
          <input id="traktClientSecret" type="password" placeholder="Cole seu Trakt Client Secret" autocomplete="off" />
        </label>
      </div>
      <div class="row" style="margin-top:0">
        <button class="primary" id="traktBtn">Salvar e Conectar Trakt.tv (Gerar Código)</button>
        <span id="traktStatus" class="status"></span>
      </div>
      <div id="traktBox" class="hidden" style="margin-top:14px;padding:14px;background:var(--bg);border-radius:8px;border:1px solid var(--line)"></div>
    </section>

    <section class="card">
      <h2>Benchmark de Hosts / Mirrors Xtream</h2>
      <p class="sub">Teste a latência (TTFB) e autenticação de múltiplos hosts direto pelo servidor <code>gru</code>.</p>
      <label>Hosts (1 por linha ou separados por vírgula)
        <textarea id="benchHosts" rows="2" placeholder="http://pfast27.com">http://pfast27.com</textarea>
      </label>
      <div class="grid" style="margin-top:12px">
        <label>Usuário Xtream (opcional)
          <input id="benchUser" type="text" autocomplete="off" />
        </label>
        <label>Senha Xtream (opcional)
          <input id="benchPass" type="password" autocomplete="off" />
        </label>
      </div>
      <div class="row">
        <button id="benchBtn">Testar latência dos hosts</button>
        <span id="benchStatus" class="status"></span>
      </div>
      <div id="benchResults"></div>
    </section>

    <section class="card">
      <h2>Playlists na Server Library</h2>
      <div id="playlistsList" class="list"></div>
    </section>
  </div>
</div>

<script>
const STORAGE_KEY = 'iptvnator_tv_admin_token';
let token = localStorage.getItem(STORAGE_KEY) || '';
let instanceId = '';

const $ = (id) => document.getElementById(id);

function apiHeaders(json) {
  const h = {};
  if (token) h['Authorization'] = 'Bearer ' + token;
  if (instanceId) h['X-IPTVnator-Instance-Id'] = instanceId;
  if (json) h['Content-Type'] = 'application/json';
  return h;
}

async function connect() {
  token = $('tokenInput').value.trim();
  $('authStatus').className = 'status';
  $('authStatus').textContent = 'Conectando…';
  try {
    const res = await fetch('/api/v1/instance', { headers: apiHeaders(false) });
    if (!res.ok) throw new Error('Token inválido (HTTP ' + res.status + ')');
    const info = await res.json();
    instanceId = info.instanceId || '';
    localStorage.setItem(STORAGE_KEY, token);
    $('authStatus').className = 'status ok';
    $('authStatus').textContent = 'Conectado ✓';
    $('panel').classList.remove('hidden');
    await Promise.all([loadSettings(), loadProfiles(), loadPlaylists()]);
  } catch (err) {
    $('authStatus').className = 'status err';
    $('authStatus').textContent = err.message || 'Falha na conexão';
    $('panel').classList.add('hidden');
  }
}

async function loadSettings() {
  const res = await fetch('/api/v1/app-state/tv-settings', { headers: apiHeaders(false) });
  if (!res.ok) return;
  const body = await res.json();
  const s = body && body.value ? JSON.parse(body.value) : {};
  $('language').value = s.language || 'pt-BR';
  $('layout').value = s.layout || 'cinema';
  $('playerEngine').value = s.playerEngine || 'auto';
  $('avplayBufferSeconds').value = String(s.avplayBufferSeconds || 5);
  $('listProfile').value = s.listProfile || 'optimized';
  $('liveFormat').value = s.liveFormat || 'auto';
  $('epg').checked = s.epg !== false;
  $('seriesAutoplay').checked = s.seriesAutoplay !== false;
  $('playerUpNextCard').checked = s.playerUpNextCard !== false;
  $('autoSelectLastProfile').checked = Boolean(s.autoSelectLastProfile);
  $('tmdbEnabled').checked = Boolean(s.tmdb && s.tmdb.enabled);
  $('tmdbApiKey').value = (s.tmdb && s.tmdb.apiKey) || '';
  $('tmdbLanguage').value = (s.tmdb && s.tmdb.language) || 'pt-BR';
  $('omdbApiKey').value = s.omdbApiKey || '';
  $('traktClientId').value = s.traktClientId || '';
  $('traktClientSecret').value = s.traktClientSecret || '';
  const ui = s.uiFlags || {};
  $('uiTheme').value = ui.theme || 'oled';
  $('uiAccent').value = ui.accentColor || '#e50914';
  $('uiFloatingSidebar').checked = ui.floatingSidebar !== false;
  $('uiTopNav').checked = ui.topNav !== false;
  $('uiHeroBillboard').checked = ui.heroBillboard !== false;
  $('uiPosterRatings').checked = ui.posterRatings !== false;
  $('uiUnifyVariants').checked = ui.unifyVariants !== false;
  $('uiWidescreenResume').checked = ui.widescreenResume !== false;
}

async function saveSettings() {
  $('saveStatus').className = 'status';
  $('saveStatus').textContent = 'Salvando…';
  const payload = {
    language: $('language').value,
    layout: $('layout').value,
    playerEngine: $('playerEngine').value,
    avplayBufferSeconds: Number($('avplayBufferSeconds').value),
    listProfile: $('listProfile').value,
    liveFormat: $('liveFormat').value,
    epg: $('epg').checked,
    seriesAutoplay: $('seriesAutoplay').checked,
    playerUpNextCard: $('playerUpNextCard').checked,
    autoSelectLastProfile: $('autoSelectLastProfile').checked,
    omdbApiKey: $('omdbApiKey').value.trim(),
    traktClientId: $('traktClientId').value.trim(),
    traktClientSecret: $('traktClientSecret').value.trim(),
    uiFlags: {
      theme: $('uiTheme').value,
      accentColor: $('uiAccent').value,
      floatingSidebar: $('uiFloatingSidebar').checked,
      topNav: $('uiTopNav').checked,
      heroBillboard: $('uiHeroBillboard').checked,
      posterRatings: $('uiPosterRatings').checked,
      unifyVariants: $('uiUnifyVariants').checked,
      widescreenResume: $('uiWidescreenResume').checked,
    },
    tmdb: {
      enabled: $('tmdbEnabled').checked,
      apiKey: $('tmdbApiKey').value.trim(),
      language: $('tmdbLanguage').value,
    },
    updatedAt: Date.now(),
  };
  try {
    const res = await fetch('/api/v1/app-state/tv-settings', {
      method: 'PUT',
      headers: apiHeaders(true),
      body: JSON.stringify({ value: JSON.stringify(payload) }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    $('saveStatus').className = 'status ok';
    $('saveStatus').textContent = 'Salvo e sincronizado ✓';
  } catch (err) {
    $('saveStatus').className = 'status err';
    $('saveStatus').textContent = 'Erro ao salvar: ' + err.message;
  }
}

async function loadProfiles() {
  const res = await fetch('/api/v1/profiles', { headers: apiHeaders(false) });
  if (!res.ok) return;
  const body = await res.json();
  const list = Array.isArray(body) ? body : (body.profiles || []);
  $('profilesList').innerHTML = list.map((p) =>
    '<span class="chip"><span class="dot" style="background:' + (p.colour || '#e50914') + '"></span>' +
    escapeHtml(p.name) + (p.kids ? ' · Kids' : '') + (p.hasPin ? ' 🔒' : '') + '</span>'
  ).join('') || '<span class="status">Nenhum perfil encontrado.</span>';
}

async function addProfile() {
  const name = $('profileName').value.trim();
  if (!name) return;
  $('profileStatus').className = 'status';
  $('profileStatus').textContent = 'Criando…';
  try {
    const pin = $('profilePin').value.trim();
    const res = await fetch('/api/v1/profiles', {
      method: 'POST',
      headers: apiHeaders(true),
      body: JSON.stringify({
        name,
        colour: $('profileColor').value,
        kids: $('profileKids').checked,
        ...(pin ? { pin } : {}),
      }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    $('profileName').value = '';
    $('profilePin').value = '';
    $('profileKids').checked = false;
    $('profileStatus').className = 'status ok';
    $('profileStatus').textContent = 'Perfil criado ✓';
    await loadProfiles();
  } catch (err) {
    $('profileStatus').className = 'status err';
    $('profileStatus').textContent = 'Erro: ' + err.message;
  }
}

async function loadPlaylists() {
  const res = await fetch('/api/v1/playlists', { headers: apiHeaders(false) });
  if (!res.ok) return;
  const body = await res.json();
  const list = Array.isArray(body) ? body : (body.playlists || []);
  $('playlistsList').innerHTML = list.map((p) =>
    '<span class="chip">📺 ' + escapeHtml(p.title || p.name || 'Playlist') +
    (p.serverUrl ? ' · ' + escapeHtml(p.serverUrl) : '') + '</span>'
  ).join('') || '<span class="status">Nenhuma playlist cadastrada.</span>';
}

async function runBenchmark() {
  const hosts = $('benchHosts').value.split(/[\\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (!hosts.length) return;
  $('benchStatus').className = 'status';
  $('benchStatus').textContent = 'Testando…';
  try {
    const res = await fetch('/api/v1/sources/benchmark', {
      method: 'POST',
      headers: apiHeaders(true),
      body: JSON.stringify({
        hosts,
        username: $('benchUser').value.trim() || undefined,
        password: $('benchPass').value.trim() || undefined,
      }),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    $('benchStatus').className = 'status ok';
    $('benchStatus').textContent = data.bestHost ? ('Mais rápido: ' + data.bestHost) : 'Nenhum host respondeu OK';
    $('benchResults').innerHTML =
      '<table><thead><tr><th>Host</th><th>Status</th><th>Auth</th><th>Latência</th></tr></thead><tbody>' +
      (data.results || []).map((r) =>
        '<tr><td>' + escapeHtml(r.host) + '</td><td>' + (r.ok ? 'HTTP ' + r.httpStatus : (r.error || 'Falha')) +
        '</td><td>' + (r.authOk ? '✓' : '—') + '</td><td>' + r.latencyMs + ' ms</td></tr>'
      ).join('') + '</tbody></table>';
  } catch (err) {
    $('benchStatus').className = 'status err';
    $('benchStatus').textContent = 'Erro: ' + err.message;
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

async function startTrakt() {
  $('traktStatus').className = 'status';
  $('traktStatus').textContent = 'Salvando credenciais e gerando código…';
  await saveSettings();
  try {
    const res = await fetch('/api/v1/trakt/device-code', {
      method: 'POST',
      headers: apiHeaders(true),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || data.message || ('HTTP ' + res.status));
    $('traktStatus').className = 'status ok';
    $('traktStatus').textContent = 'Aguardando autorização…';
    $('traktBox').classList.remove('hidden');
    $('traktBox').innerHTML =
      'Acesse <a style="color:#fff" target="_blank" href="' + escapeHtml(data.verification_url) + '">' +
      escapeHtml(data.verification_url) + '</a> e digite o código: <strong style="font-size:22px;color:#e50914;margin-left:8px">' +
      escapeHtml(data.user_code) + '</strong>';
    const intervalMs = Math.max(5, data.interval || 5) * 1000;
    const poll = setInterval(async () => {
      const p = await fetch('/api/v1/trakt/poll', {
        method: 'POST',
        headers: apiHeaders(true),
        body: JSON.stringify({ deviceCode: data.device_code, device_code: data.device_code }),
      });
      const st = await p.json().catch(() => ({}));
      if (st.status === 'connected') {
        clearInterval(poll);
        $('traktStatus').className = 'status ok';
        $('traktStatus').textContent = 'Trakt.tv conectado ✓';
      } else if (st.status === 'expired') {
        clearInterval(poll);
        $('traktStatus').className = 'status err';
        $('traktStatus').textContent = 'Código expirado. Tente novamente.';
      }
    }, intervalMs);
  } catch (err) {
    $('traktStatus').className = 'status err';
    $('traktStatus').textContent = err.message || 'Trakt indisponível';
  }
}

$('connectBtn').addEventListener('click', connect);
$('saveSettingsBtn').addEventListener('click', saveSettings);
$('addProfileBtn').addEventListener('click', addProfile);
$('benchBtn').addEventListener('click', runBenchmark);
$('traktBtn').addEventListener('click', startTrakt);

if (token) {
  $('tokenInput').value = token;
  connect();
}
</script>
</body>
</html>`;

export function mountTvConfigPage(app: Express): void {
    app.get('/tv-config', (_req, res) => {
        res.set('Cache-Control', 'no-store');
        res.type('text/html; charset=utf-8').send(TV_CONFIG_HTML);
    });
}
