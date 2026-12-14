(() => {
  const AUTH_URL = 'https://iwrfzlegtiitujwbkpwq.supabase.co';
  const AUTH_PUBLIC_KEY = 'sb_publishable_gs5bTVZas1rcQ8EBU9OnPg_qWNnZ_vG';
  const API_URL = 'https://api.helloping.ai';
  const CALLBACK = 'hnch_waitlist';
  const AUTH_STORAGE = 'hnch-early-access-auth';
  const WAITLIST_STORAGE = 'hnch-early-access-confirmed-user';
  const dialog = document.getElementById('access-dialog');
  const trigger = document.getElementById('early-access');
  const homepageStatus = document.getElementById('early-access-status');
  const title = document.getElementById('access-title');
  const description = document.getElementById('access-description');
  const methods = document.getElementById('access-methods');
  const emailForm = document.getElementById('access-email-form');
  const emailInput = document.getElementById('access-email');
  const emailError = document.getElementById('access-email-error');
  const sendCodeButton = document.getElementById('access-send-code');
  const codeForm = document.getElementById('access-code-form');
  const codeInput = document.getElementById('access-code');
  const resend = document.getElementById('access-resend');
  const retry = document.getElementById('access-retry');
  const done = document.getElementById('access-done');
  const status = dialog.querySelector('.modal-status');
  const close = dialog.querySelector('.modal-close');
  const signInTitle = title.textContent;
  const signInDescription = description.textContent;
  let auth, email;
  let busy = false;

  function authClient() {
    if (!auth) {
      auth = window.supabase.createClient(AUTH_URL, AUTH_PUBLIC_KEY, {
        auth: {
          flowType: 'pkce',
          detectSessionInUrl: false,
          autoRefreshToken: true,
          persistSession: true,
          storageKey: AUTH_STORAGE,
        },
      }).auth;
      auth.onAuthStateChange(event => {
        if (event === 'SIGNED_OUT' && !homepageStatus.hidden) {
          setJoined(false);
          if (!done.hidden) showMethods();
        }
      });
    }
    return auth;
  }

  function setJoined(joined) {
    trigger.hidden = joined;
    homepageStatus.hidden = !joined;
  }

  function hasConfirmedEnrollment(userId) {
    try {
      return Boolean(userId) && window.localStorage.getItem(WAITLIST_STORAGE) === userId;
    } catch {
      return false;
    }
  }

  async function currentSession() {
    const { data, error } = await authClient().getSession();
    if (error) throw error;
    return data.session;
  }

  function message(text = '') {
    status.textContent = text;
    status.hidden = !text;
  }

  function screen(heading, detail, visible) {
    title.textContent = heading;
    description.textContent = detail;
    description.hidden = !detail;
    for (const panel of [methods, codeForm, retry, done]) panel.hidden = panel !== visible;
    message();
  }

  function showMethods() {
    screen(signInTitle, signInDescription, methods);
    updateSendCode();
  }

  function updateSendCode() {
    sendCodeButton.disabled = busy || !emailInput.validity.valid;
  }

  function showEmailError(visible) {
    emailError.hidden = !visible;
    if (visible) {
      emailInput.setAttribute('aria-invalid', 'true');
      emailInput.setAttribute('aria-describedby', emailError.id);
    } else {
      emailInput.removeAttribute('aria-invalid');
      emailInput.removeAttribute('aria-describedby');
    }
  }

  function setBusy(value) {
    busy = value;
    for (const control of dialog.querySelectorAll('button, input')) {
      if (control !== sendCodeButton) control.disabled = value;
    }
    updateSendCode();
    dialog.setAttribute('aria-busy', String(value));
  }

  async function run(task, failure) {
    if (busy) return;
    message();
    setBusy(true);
    try {
      await task();
    } catch {
      message(failure);
    } finally {
      setBusy(false);
      if (!codeForm.hidden && !status.hidden) codeInput.focus();
      if (!retry.hidden) retry.focus();
      if (!done.hidden) done.focus();
    }
  }

  async function api(path, options) {
    const response = await fetch(API_URL + path, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      ...options,
    });
    const result = await response.json();
    if (!response.ok || result.code !== 0 || !result.data) throw new Error('Waitlist request failed');
    return result.data;
  }

  async function finishEnrollment(session, showConfirmation = true) {
    if (!session?.access_token) throw new Error('Missing access token');
    if (showConfirmation) screen('Joining the waitlist…', 'Confirming your spot.', null);
    try {
      const login = await api('/api/v1/users/login', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: session.access_token }),
      });
      if (!login.user?.waitlistJoinedAt) {
        if (typeof login.token !== 'string' || !login.token) throw new Error('Missing session');
        const result = await api('/api/v1/waitlist/join', {
          headers: { Authorization: `Bearer ${login.token}` },
        });
        if (typeof result.joinedAt !== 'string' || !result.joinedAt) throw new Error('Missing enrollment');
      }
    } catch {
      screen('Signed in', 'We couldn’t confirm your spot yet. Please try again.', retry);
      return;
    }

    try {
      if (session.user?.id) window.localStorage.setItem(WAITLIST_STORAGE, session.user.id);
    } catch {
      // Supabase sessions can still be verified when browser storage is unavailable.
    }
    setJoined(true);
    if (showConfirmation) screen(homepageStatus.textContent, '', done);
  }

  function showDialog() {
    if (!dialog.open) dialog.showModal();
    close.focus();
  }

  trigger.addEventListener('click', () => {
    if (retry.hidden && codeForm.hidden) {
      showMethods();
    }
    showDialog();
  });

  close.addEventListener('click', () => dialog.close());
  done.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    (homepageStatus.hidden ? trigger : homepageStatus).focus({ preventScroll: true });
  });
  dialog.addEventListener('cancel', event => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener('click', event => {
    if (busy || event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });

  for (const button of dialog.querySelectorAll('[data-provider]')) {
    button.addEventListener('click', () => {
      const provider = button.dataset.provider;
      run(async () => {
        const redirect = new URL('/', window.location.origin);
        redirect.searchParams.set(CALLBACK, '1');
        const { data, error } = await authClient().signInWithOAuth({
          provider,
          options: { redirectTo: redirect.href, skipBrowserRedirect: true },
        });
        if (error || !data.url) throw new Error('Could not start sign-in');
        window.location.assign(data.url);
      }, 'Couldn’t start sign-in. Try again or continue with email.');
    });
  }

  async function sendCode(address) {
    const { error } = await authClient().signInWithOtp({
      email: address,
      options: { shouldCreateUser: true },
    });
    if (error) throw error;
  }

  emailInput.addEventListener('input', () => {
    updateSendCode();
    if (!emailInput.value || emailInput.validity.valid) showEmailError(false);
  });
  emailInput.addEventListener('change', updateSendCode);
  emailInput.addEventListener('blur', () => {
    showEmailError(Boolean(emailInput.value) && !emailInput.validity.valid);
  });
  emailForm.addEventListener('submit', event => {
    event.preventDefault();
    if (!emailInput.validity.valid) return;
    const address = emailInput.value.trim();
    run(async () => {
      await sendCode(address);
      email = address;
      screen('Check your email', `Enter the code we sent to ${email}.`, codeForm);
      codeForm.reset();
    }, 'Couldn’t send a code. Check your email address and try again shortly.')
      .then(() => { if (!codeForm.hidden) codeInput.focus(); });
  });

  resend.addEventListener('click', () => {
    run(async () => {
      await sendCode(email);
      message('We sent you a new code.');
    }, 'Couldn’t resend the code. Wait a minute and try again.');
  });

  document.getElementById('access-change-email').addEventListener('click', () => {
    showMethods();
    emailInput.focus();
  });

  codeForm.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const { data, error } = await authClient().verifyOtp({
        email, token: codeInput.value.trim(), type: 'email',
      });
      if (error) throw error;
      codeForm.reset();
      await finishEnrollment(data.session);
    }, 'Couldn’t verify that code. Try again or request a new one.');
  });

  retry.addEventListener('click', () => {
    run(async () => {
      const session = await currentSession();
      if (session) {
        await finishEnrollment(session);
      } else {
        showMethods();
        message('Please sign in again to join the waitlist.');
      }
    }, 'Couldn’t join the waitlist. Please try again.');
  });

  async function restoreEnrollment() {
    try {
      const session = await currentSession();
      if (!session) return;
      if (hasConfirmedEnrollment(session.user?.id)) setJoined(true);
      else await finishEnrollment(session, false);
    } catch {
      // An unavailable or expired session leaves early access available.
    }
  }

  window.addEventListener('storage', async event => {
    if (event.key !== WAITLIST_STORAGE && event.key !== AUTH_STORAGE && event.key !== null) return;
    try {
      const session = await currentSession();
      setJoined(hasConfirmedEnrollment(session?.user?.id));
      if (homepageStatus.hidden && !done.hidden) showMethods();
    } catch {
      setJoined(false);
    }
  });

  async function initialize() {
    const callback = new URL(window.location.href);
    if (callback.searchParams.get(CALLBACK) !== '1') {
      await restoreEnrollment();
      return;
    }

    const code = callback.searchParams.get('code');
    for (const key of [CALLBACK, 'code', 'error', 'error_code', 'error_description']) {
      callback.searchParams.delete(key);
    }
    callback.hash = '';
    window.history.replaceState(null, '', callback);
    showDialog();
    if (code) {
      screen('Signing in…', '', null);
      await run(async () => {
        const { data, error } = await authClient().exchangeCodeForSession(code);
        if (error) throw error;
        await finishEnrollment(data.session);
      }, '');
      if (homepageStatus.hidden && retry.hidden) {
        showMethods();
        message('Couldn’t finish sign-in. Try again or continue with email.');
      }
    } else {
      message('Sign-in wasn’t completed. Try again or continue with email.');
    }
  }
  initialize().finally(() => { trigger.hidden = !homepageStatus.hidden; });
})();
