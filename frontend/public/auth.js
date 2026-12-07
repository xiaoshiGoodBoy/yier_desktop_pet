(() => {
  const sessionKey = "bubu-session-user";
  const usersKey = "bubu-local-users-v1";
  const gate = document.querySelector("#authGate");
  const shell = document.querySelector(".app-shell");
  const form = document.querySelector("#authForm");
  const identity = document.querySelector("#authIdentity");
  const password = document.querySelector("#authPassword");
  const error = document.querySelector("#authError");
  const heading = document.querySelector("#authHeading");
  const subtitle = document.querySelector("#authSubtitle");
  const submit = document.querySelector("#authSubmit");
  const switchButton = document.querySelector("#authSwitch");
  let registerMode = false;
  const users = () => JSON.parse(localStorage.getItem(usersKey) || "[]");
  const setUsers = (items) => localStorage.setItem(usersKey, JSON.stringify(items));
  const hashPassword = async (value, salt) => { const bytes = new TextEncoder().encode(`${salt}:${value}`); const digest = await crypto.subtle.digest("SHA-256", bytes); return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(""); };
  const updateMode = () => { heading.textContent = registerMode ? "创建账号" : "欢迎回来"; subtitle.textContent = registerMode ? "账号数据会按用户独立保存" : "登录后继续管理你的任务与陪伴记录"; submit.textContent = registerMode ? "创建并登录" : "登录"; switchButton.textContent = registerMode ? "已有账号？返回登录" : "还没有账号？创建一个"; };
  const session = JSON.parse(localStorage.getItem(sessionKey) || "null");
  if (session) { gate.classList.add("hidden"); shell.classList.add("authenticated"); }
  if (session && document.querySelector("#accountName")) document.querySelector("#accountName").textContent = session.displayName || session.identity;
  document.querySelector("#logoutButton")?.addEventListener("click", () => { localStorage.removeItem(sessionKey); location.reload(); });
  switchButton.addEventListener("click", () => { registerMode = !registerMode; error.textContent = ""; updateMode(); });
  form.addEventListener("submit", async (event) => { event.preventDefault(); const name = identity.value.trim().toLowerCase(); const pass = password.value; if (name.length < 3 || pass.length < 6) { error.textContent = "请输入有效账号，密码至少 6 位"; return; } const list = users(); const found = list.find((user) => user.identity === name); if (registerMode) { if (found) { error.textContent = "这个账号已经存在"; return; } const salt = crypto.getRandomValues(new Uint32Array(4)).join("-"); const user = { id: `user_${Date.now()}`, identity: name, displayName: name.split("@")[0], salt, passwordHash: await hashPassword(pass, salt), createdAt: Date.now() }; list.push(user); setUsers(list); localStorage.setItem(sessionKey, JSON.stringify({ id: user.id, identity: user.identity, displayName: user.displayName })); location.reload(); return; } if (!found || found.passwordHash !== await hashPassword(pass, found.salt || "")) { error.textContent = "账号或密码不正确"; return; } localStorage.setItem(sessionKey, JSON.stringify({ id: found.id, identity: found.identity, displayName: found.displayName })); location.reload(); });
  updateMode();
})();
