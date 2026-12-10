const $ = (id) => document.getElementById(id);
const form = $('auth-form');
let busy = false;
let mode;

function message(text = '', success = false) {
  $('message').textContent = text;
  $('message').hidden = !text;
  $('message').classList.toggle('success', success);
}
function resetErrors() {
  for (const id of ['email', 'password', 'confirm-password']) $(id).removeAttribute('aria-invalid');
  for (const id of ['email-error', 'password-error', 'confirm-error']) $(id).textContent = '';
  message();
}
function render() {
  mode = location.pathname === '/register' ? 'register' : 'login';
  const register = mode === 'register';
  document.body.dataset.mode = mode;
  document.title = `${register ? 'Створити акаунт' : 'Вхід'} — LNU maps`;
  $('auth').hidden = false;
  $('account').hidden = true;
  $('page-title').textContent = register ? 'Створити акаунт' : 'Вхід у застосунок';
  $('subtitle').textContent = register ? 'Зареєструйтеся, щоб переглядати свій розклад.' : 'Увійдіть, щоб переглядати свій розклад.';
  $('confirm-field').hidden = !register;
  $('confirm-password').disabled = !register;
  $('confirm-password').required = register;
  $('password').autocomplete = register ? 'new-password' : 'current-password';
  $('submit').textContent = register ? 'Зареєструватися' : 'Увійти';
  $('switch-label').textContent = register ? 'Вже маєш акаунт?' : 'Немає акаунта?';
  $('switch-link').textContent = register ? 'Увійти' : 'Зареєструватися';
  $('switch-link').href = register ? '/login' : '/register';
  form.reset();
  resetErrors();
}
function navigate(path) {
  history.pushState(null, '', path);
  render();
  $('page-title').tabIndex = -1;
  $('page-title').focus();
}
$('switch-link').addEventListener('click', (event) => {
  if (busy || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) { if (busy) event.preventDefault(); return; }
  event.preventDefault();
  navigate($('switch-link').getAttribute('href'));
});
window.addEventListener('popstate', render);
for (const input of form.querySelectorAll('input')) input.addEventListener('input', () => {
  input.removeAttribute('aria-invalid');
  const errorId = input.getAttribute('aria-describedby');
  if (errorId) $(errorId).textContent = '';
  message();
});
function showAccount(user) {
  $('auth').hidden = true;
  $('account').hidden = false;
  $('account-email').textContent = user.email;
  document.title = 'Ваш акаунт — LNU maps';
  form.reset();
  $('account-title').tabIndex = -1;
  $('account-title').focus();
}
async function api(path, body, method = 'POST') {
  const response = await fetch(path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Не вдалося виконати запит. Спробуйте ще раз.');
  return data;
}
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  resetErrors();
  const email = $('email').value.trim();
  const password = $('password').value;
  let firstInvalid;
  function invalid(id, errorId, text) {
    $(id).setAttribute('aria-invalid', 'true');
    $(errorId).textContent = text;
    firstInvalid ??= $(id);
  }
  if (!email || !$('email').validity.valid) invalid('email', 'email-error', 'Вкажіть коректну електронну пошту.');
  if (password.length < 8 || password.length > 128) invalid('password', 'password-error', 'Пароль має містити від 8 до 128 символів.');
  if (mode === 'register' && $('confirm-password').value !== password) invalid('confirm-password', 'confirm-error', 'Паролі не збігаються.');
  if (firstInvalid) { firstInvalid.focus(); return; }
  busy = true;
  const submittedMode = mode;
  const button = $('submit');
  button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  button.textContent = mode === 'register' ? 'Створюємо акаунт…' : 'Входимо…';
  try {
    const data = await api(`/api/auth/${submittedMode}`, { email, password });
    if (submittedMode !== mode) return;
    if (submittedMode === 'register') {
      navigate('/login');
      $('email').value = email;
      message('Акаунт створено! Увійдіть зі своїм паролем.', true);
      $('password').focus();
    } else showAccount(data.user);
  } catch (error) {
    if (submittedMode === mode) message(error instanceof TypeError ? 'Немає зв’язку із сервером. Перевірте підключення.' : error.message);
  } finally {
    busy = false;
    button.disabled = false;
    form.removeAttribute('aria-busy');
    button.textContent = mode === 'register' ? 'Зареєструватися' : 'Увійти';
  }
});
$('logout').addEventListener('click', async () => {
  $('logout').disabled = true;
  try { await api('/api/auth/logout'); navigate('/login'); }
  catch { $('account-email').textContent = 'Не вдалося вийти. Спробуйте ще раз.'; }
  finally { $('logout').disabled = false; }
});
render();
// Restore a server-side session without storing credentials in localStorage.
api('/api/auth/me', undefined, 'GET').then(({ user }) => {
  if (!busy && !$('email').value && !$('password').value) showAccount(user);
}).catch(() => {});
