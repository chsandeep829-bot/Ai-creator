const html = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="theme-color" content="#0b0b0c" />
  <title>CODEVANTA AI Studio</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0b0c; --panel: #121214; --panel-2: #19191c;
      --text: #f4f1e9; --muted: #a6a198; --line: #2b2924;
      --gold: #d6ad5b; --gold-2: #f0d28e; --gold-soft: rgba(214,173,91,.12);
      --input: #0e0e10; --shadow: 0 18px 60px rgba(0,0,0,.25);
    }
    html[data-theme="light"] {
      color-scheme: light;
      --bg: #f6f4ef; --panel: #fffefa; --panel-2: #f0ede5;
      --text: #191815; --muted: #706b60; --line: #e4dece;
      --gold: #9b742b; --gold-2: #76551b; --gold-soft: rgba(155,116,43,.10);
      --input: #fffefa; --shadow: 0 18px 60px rgba(56,43,17,.08);
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--text); font: 14px/1.5 Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    button, textarea { font: inherit; }
    button { cursor: pointer; }
    .shell { min-height: 100vh; display: grid; grid-template-columns: 250px minmax(0,1fr); }
    aside { background: var(--panel); border-right: 1px solid var(--line); padding: 25px 17px; display:flex; flex-direction:column; gap:28px; }
    .brand { display:flex; align-items:center; gap:11px; padding:0 9px; }
    .brand-mark { width:36px; height:36px; border:1px solid var(--gold); color:var(--gold-2); border-radius:11px; display:grid; place-items:center; font-weight:800; letter-spacing:-1px; box-shadow: inset 0 0 18px var(--gold-soft); }
    .brand-name { font-size:14px; font-weight:800; letter-spacing:1.5px; }
    .brand-sub { color:var(--muted); font-size:10px; letter-spacing:2px; margin-top:2px; }
    .nav-label { color:var(--muted); font-size:10px; letter-spacing:1.8px; padding:0 11px; margin-bottom:8px; }
    nav { display:grid; gap:5px; }
    .nav-item { border:0; background:transparent; color:var(--muted); padding:11px 12px; text-align:left; border-radius:9px; display:flex; gap:12px; align-items:center; }
    .nav-item:hover,.nav-item.active { color:var(--text); background:var(--gold-soft); }
    .nav-item.active { box-shadow: inset 2px 0 var(--gold); }
    .nav-icon { width:18px; text-align:center; color:var(--gold); font-size:16px; }
    .side-bottom { margin-top:auto; border:1px solid var(--line); background:var(--panel-2); padding:13px; border-radius:12px; }
    .side-bottom strong { display:block; font-size:12px; margin-bottom:4px; }
    .side-bottom span { color:var(--muted); font-size:11px; }
    main { min-width:0; padding:26px clamp(18px,4vw,54px) 50px; max-width:1500px; width:100%; margin:0 auto; }
    header { display:flex; justify-content:space-between; align-items:center; gap:15px; margin-bottom:42px; }
    .eyebrow { color:var(--gold); font-size:10px; font-weight:700; letter-spacing:2.3px; text-transform:uppercase; }
    h1 { font-size:clamp(28px,4vw,42px); letter-spacing:-1.6px; line-height:1.12; margin:12px 0 10px; }
    h1 em { color:var(--gold); font-style:normal; }
    .intro { color:var(--muted); max-width:620px; font-size:14px; }
    .top-actions { display:flex; align-items:center; gap:10px; }
    .icon-btn { width:40px; height:40px; border:1px solid var(--line); color:var(--text); background:var(--panel); border-radius:11px; }
    .avatar { width:36px; height:36px; display:grid; place-items:center; border-radius:50%; background:var(--gold-soft); color:var(--gold-2); border:1px solid var(--line); font-weight:700; }
    .section-head { display:flex; align-items:center; justify-content:space-between; margin:30px 0 14px; }
    h2 { font-size:15px; margin:0; letter-spacing:.1px; }
    .subtle { color:var(--muted); font-size:11px; }
    .grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:14px; }
    .card { border:1px solid var(--line); background:var(--panel); border-radius:15px; padding:19px; box-shadow:var(--shadow); }
    .feature-icon { width:38px; height:38px; border-radius:11px; display:grid; place-items:center; color:var(--gold); background:var(--gold-soft); font-size:18px; margin-bottom:15px; }
    .card h3 { font-size:13px; margin:0 0 6px; }
    .card p { color:var(--muted); font-size:11px; margin:0; }
    .chat-card { margin-top:20px; border:1px solid var(--line); border-radius:17px; overflow:hidden; background:var(--panel); }
    .chat-top { padding:17px 20px; display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--line); }
    .status { color:var(--gold); font-size:10px; display:flex; align-items:center; gap:7px; }
    .dot { width:6px; height:6px; border-radius:50%; background:var(--gold); }
    .chat-body { padding:22px; min-height:175px; }
    .assistant-line { display:flex; gap:12px; max-width:690px; }
    .assistant-mark { flex:0 0 30px; height:30px; border:1px solid var(--gold); color:var(--gold); display:grid; place-items:center; border-radius:9px; }
    .message { background:var(--panel-2); border:1px solid var(--line); padding:13px 15px; border-radius:4px 13px 13px 13px; font-size:12px; }
    .message strong { color:var(--gold-2); }
    .message p { margin:5px 0 0; color:var(--muted); }
    .composer { border-top:1px solid var(--line); padding:14px; display:flex; gap:10px; align-items:end; }
    textarea { flex:1; resize:vertical; min-height:45px; max-height:130px; border:1px solid var(--line); border-radius:10px; background:var(--input); color:var(--text); padding:12px; outline:none; }
    textarea:focus { border-color:var(--gold); }
    .send { border:0; border-radius:10px; background:var(--gold); color:#17130b; padding:0 17px; height:45px; font-weight:800; }
    .send:hover { background:var(--gold-2); }
    .notice { color:var(--muted); font-size:10px; padding:0 18px 13px; }
    footer { color:var(--muted); font-size:10px; text-align:center; padding:28px 0 0; }
    @media(max-width:850px) { .shell{grid-template-columns:1fr} aside{padding:13px 16px; border-right:0; border-bottom:1px solid var(--line); gap:12px} .brand{padding:0 3px} nav{display:flex; overflow:auto} .nav-label,.side-bottom{display:none} .nav-item{white-space:nowrap;padding:9px 11px} main{padding-top:25px} header{margin-bottom:30px} }
    @media(max-width:600px) { .grid{grid-template-columns:1fr} .grid .card{padding:15px} .top-actions .avatar{display:none} h1{font-size:30px} .chat-body{padding:15px} .composer{padding:10px} .send{padding:0 13px} }
  </style>
</head>
<body>
  <div class="shell">
    <aside>
      <div class="brand">
        <div class="brand-mark">CV</div>
        <div><div class="brand-name">CODEVANTA</div><div class="brand-sub">AI STUDIO</div></div>
      </div>
      <div>
        <div class="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          <button class="nav-item active" data-page="Overview"><span class="nav-icon">⌂</span>Overview</button>
          <button class="nav-item" data-page="AI Creator"><span class="nav-icon">✧</span>AI Creator</button>
          <button class="nav-item" data-page="My Models"><span class="nav-icon">◈</span>My Models</button>
          <button class="nav-item" data-page="Datasets"><span class="nav-icon">▤</span>Datasets</button>
          <button class="nav-item" data-page="Training Center"><span class="nav-icon">⟳</span>Training Center</button>
          <button class="nav-item" data-page="Playground"><span class="nav-icon">⌘</span>Playground</button>
        </nav>
      </div>
      <div class="side-bottom"><strong>✦ Your AI workshop</strong><span>Describe an idea. Let your Creator Agent design the model.</span></div>
    </aside>
    <main>
      <header>
        <div><div class="eyebrow">YOUR MODEL-BUILDING WORKSPACE</div><h1>Build something <em>intelligent.</em></h1><div class="intro">Turn your ideas into new AI models. Design architectures, prepare datasets and train from randomly initialized weights — all in one studio.</div></div>
        <div class="top-actions"><button class="icon-btn" id="themeToggle" aria-label="Switch theme" title="Switch dark/light theme">☼</button><div class="avatar">CV</div></div>
      </header>
      <div class="section-head"><h2>Your creative workspace</h2><span class="subtle">START WITH AN IDEA</span></div>
      <section class="grid">
        <article class="card"><div class="feature-icon">✧</div><h3>AI Creator</h3><p>Chat with your Creator Agent to plan a completely new model.</p></article>
        <article class="card"><div class="feature-icon">◈</div><h3>Model Architect</h3><p>Generate a model design, tokenizer plan and training configuration.</p></article>
        <article class="card"><div class="feature-icon">⟳</div><h3>Training Studio</h3><p>Review the plan and approve training before compute is used.</p></article>
      </section>
      <section class="chat-card">
        <div class="chat-top"><div><h2>Talk to your AI Creator</h2><div class="subtle">Your idea is the starting point</div></div><div class="status"><span class="dot"></span>WORKSPACE READY</div></div>
        <div class="chat-body" id="chatBody">
          <div class="assistant-line"><div class="assistant-mark">✧</div><div class="message"><strong>Welcome to CODEVANTA AI Studio.</strong><p>Tell me what kind of AI you want to create — for example, “Build a small Python coding assistant.” I'll help turn your idea into a model blueprint. Provider connection and generation will be enabled in the next development steps.</p></div></div>
        </div>
        <form class="composer" id="ideaForm"><textarea id="idea" placeholder="Describe the AI you want to create..." aria-label="Describe your AI idea"></textarea><button class="send" type="submit">Send ↗</button></form>
        <div class="notice">No model training starts without your approval. Never paste API keys into this chat.</div>
      </section>
      <footer>CODEVANTA AI STUDIO · CREATE WITH PURPOSE · TRAIN FROM SCRATCH</footer>
    </main>
  </div>
  <script>
    const root = document.documentElement;
    const themeButton = document.getElementById('themeToggle');
    const savedTheme = localStorage.getItem('codevanta-theme');
    if (savedTheme === 'light' || savedTheme === 'dark') root.dataset.theme = savedTheme;
    function updateThemeButton() {
      const light = root.dataset.theme === 'light';
      themeButton.textContent = light ? '☾' : '☼';
      themeButton.setAttribute('aria-label', light ? 'Switch to dark theme' : 'Switch to light theme');
      document.querySelector('meta[name="theme-color"]').content = light ? '#f6f4ef' : '#0b0b0c';
    }
    updateThemeButton();
    themeButton.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      localStorage.setItem('codevanta-theme', root.dataset.theme);
      updateThemeButton();
    });
    document.querySelectorAll('.nav-item').forEach(button => {
      button.addEventListener('click', () => {
        document.querySelectorAll('.nav-item').forEach(item => item.classList.remove('active'));
        button.classList.add('active');
        if (button.dataset.page !== 'Overview') {
          const body = document.getElementById('chatBody');
          body.innerHTML = '<div class="assistant-line"><div class="assistant-mark">✧</div><div class="message"><strong>' + button.dataset.page + '</strong><p>This workspace section is planned and will be implemented in upcoming steps.</p></div></div>';
        }
      });
    });
    document.getElementById('ideaForm').addEventListener('submit', event => {
      event.preventDefault();
      const field = document.getElementById('idea');
      const value = field.value.trim();
      if (!value) return;
      const body = document.getElementById('chatBody');
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;justify-content:flex-end;margin-top:14px';
      const bubble = document.createElement('div');
      bubble.className = 'message';
      bubble.style.cssText = 'max-width:75%;border-radius:13px 4px 13px 13px';
      bubble.textContent = value;
      row.appendChild(bubble);
      body.appendChild(row);
      const reply = document.createElement('div');
      reply.className = 'assistant-line';
      reply.style.marginTop = '14px';
      reply.innerHTML = '<div class="assistant-mark">✧</div><div class="message"><strong>Idea received.</strong><p>The AI provider connection is not configured yet. In the next steps we'll connect your chosen provider securely and let the Creator Agent turn this idea into a model blueprint.</p></div>';
      body.appendChild(reply);
      field.value = '';
      body.scrollTop = body.scrollHeight;
    });
  </script>
</body>
</html>`;

export default {
  async fetch(_request: Request): Promise<Response> {
    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store"
      }
    });
  }
};
