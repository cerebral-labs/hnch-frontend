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
  const waitlistTitle = document.getElementById('waitlist-status-label').textContent;
  const waitlistHandle = document.getElementById('waitlist-handle');
  const title = document.getElementById('access-title');
  const description = document.getElementById('access-description');
  const methods = document.getElementById('access-methods');
  const emailForm = document.getElementById('access-email-form');
  const emailInput = document.getElementById('access-email');
  const emailError = document.getElementById('access-email-error');
  const sendCodeButton = document.getElementById('access-send-code');
  const codeForm = document.getElementById('access-code-form');
  const codeInput = document.getElementById('access-code');
  const usernameForm = document.getElementById('access-username-form');
  const usernameInput = document.getElementById('access-username');
  const usernameError = document.getElementById('access-username-error');
  const saveUsername = document.getElementById('access-save-username');
  const resend = document.getElementById('access-resend');
  const retry = document.getElementById('access-retry');
  const done = document.getElementById('access-done');
  const status = dialog.querySelector('.modal-status');
  const close = dialog.querySelector('.modal-close');
  const signInTitle = title.textContent;
  const signInDescription = description.textContent;
  let auth, email;
  let account;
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
        if (event === 'SIGNED_OUT') {
          account = undefined;
          setJoined(false);
          if (!done.hidden || !usernameForm.hidden || !retry.hidden) showMethods();
        }
      });
    }
    return auth;
  }

  function setJoined(joined, username = '') {
    trigger.hidden = joined;
    homepageStatus.hidden = !joined;
    waitlistHandle.textContent = username ? `@${username}` : '';
    waitlistHandle.hidden = !username;
  }

  function confirmedUsername(userId) {
    try {
      const enrollment = JSON.parse(window.localStorage.getItem(WAITLIST_STORAGE));
      if (userId && enrollment?.userId === userId && typeof enrollment.username === 'string') {
        return enrollment.username;
      }
    } catch {
      // Earlier builds stored just the user ID. Read their username from the API.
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
    for (const panel of [methods, codeForm, usernameForm, retry, done]) panel.hidden = panel !== visible;
    message();
  }

  function showMethods() {
    screen(signInTitle, signInDescription, methods);
    updateSendCode();
  }

  function updateSendCode() {
    sendCodeButton.disabled = busy || !emailInput.validity.valid;
  }

  function validUsername(name) {
    return name.length >= 4 && name.length <= 30 &&
      /^\p{L}[\p{L}\p{M}\p{N}_]*$/u.test(name) && !name.endsWith('_');
  }

  function updateSaveUsername() {
    saveUsername.disabled = busy || !validUsername(usernameInput.value.trim().toLowerCase());
  }

  function showUsernameError(text = '') {
    usernameError.textContent = text;
    usernameError.hidden = !text;
    usernameInput.setAttribute('aria-invalid', String(Boolean(text)));
    usernameInput.setAttribute('aria-describedby', text ? 'access-description access-username-error' : 'access-description');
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
      if (control !== sendCodeButton && control !== saveUsername) control.disabled = value;
    }
    updateSendCode();
    updateSaveUsername();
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
      if (!usernameForm.hidden) usernameInput.focus();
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
    if (!response.ok || result.code !== 0 || !result.data) {
      throw Object.assign(new Error('Waitlist request failed'), { code: result.code || response.status });
    }
    return result.data;
  }

  function showConfirmation() {
    screen(waitlistTitle, waitlistHandle.textContent, done);
  }

  function confirmEnrollment(user) {
    try {
      window.localStorage.setItem(WAITLIST_STORAGE, JSON.stringify({ userId: user.id, username: user.name }));
    } catch {
      // Supabase sessions can still be verified when browser storage is unavailable.
    }
    setJoined(true, user.name);
    showConfirmation();
  }

  async function joinWaitlist(user, showDialogConfirmation) {
    if (!user.joinedAt) {
      if (showDialogConfirmation) screen('Joining the waitlist…', 'Confirming your spot.', null);
      const result = await api('/api/v1/waitlist/join', {
        headers: { Authorization: `Bearer ${user.token}` },
      });
      if (typeof result.joinedAt !== 'string') throw new Error('Missing enrollment');
    }
    if (account === user) confirmEnrollment(user);
  }

  async function finishEnrollment(session, showDialogConfirmation = true) {
    if (showDialogConfirmation) screen('Signing in…', '', null);
    try {
      const login = await api('/api/v1/users/login', {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: session.access_token }),
      });
      if (!login.token || !login.user || !session.user?.id) throw new Error('Missing account');
      account = { id: session.user.id, token: login.token, name: login.user.name?.trim(), joinedAt: login.user.waitlistJoinedAt };
      if (account.name) await joinWaitlist(account, showDialogConfirmation);
      else {
        setJoined(Boolean(account.joinedAt));
        screen('Choose a username', 'Use 4–30 characters. Start with a letter and use letters, numbers, or underscores. End with a letter or number.', usernameForm);
        showUsernameError();
      }
    } catch {
      screen('Signed in', 'We couldn’t confirm your spot yet. Please try again.', retry);
    }
  }

  function showDialog() {
    if (!dialog.open) dialog.showModal();
    close.focus();
  }

  trigger.addEventListener('click', () => {
    if (retry.hidden && codeForm.hidden && usernameForm.hidden) {
      showMethods();
    }
    showDialog();
    if (!usernameForm.hidden) usernameInput.focus();
  });

  homepageStatus.addEventListener('click', () => {
    if (usernameForm.hidden && retry.hidden) showConfirmation();
    showDialog();
    if (!usernameForm.hidden) usernameInput.focus();
    else if (!retry.hidden) retry.focus();
    else done.focus();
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

  usernameInput.addEventListener('input', () => {
    showUsernameError();
    updateSaveUsername();
  });

  usernameForm.addEventListener('submit', event => {
    event.preventDefault();
    const name = usernameInput.value.trim().toLowerCase();
    const user = account;
    if (!user || !validUsername(name)) return;
    run(async () => {
      const options = {
        headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      };
      try {
        const availability = await api('/api/v1/users/name/exist', options);
        if (availability.exist) {
          showUsernameError('That username is taken. Try another one.');
          return;
        }
        const result = await api('/api/v1/users/name', options);
        if (result.exist !== false) throw new Error('Missing username confirmation');
      } catch (error) {
        if (account !== user) return;
        if (error.code === 409) {
          showUsernameError('That username is taken. Try another one.');
          return;
        }
        if (error.code === 401) {
          screen('You’re signed in', 'Reconnect to save your username.', retry);
          return;
        }
        throw error;
      }
      if (account !== user) return;
      user.name = name;
      try {
        await joinWaitlist(user, true);
      } catch {
        screen('Username saved', 'We couldn’t confirm your waitlist spot yet. Please try again.', retry);
      }
    }, 'Couldn’t save your username. Please try again.');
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
      const username = confirmedUsername(session.user?.id);
      if (username) setJoined(true, username);
      else await finishEnrollment(session, false);
    } catch {
      // An unavailable or expired session leaves early access available.
    }
  }

  window.addEventListener('storage', async event => {
    if (event.key !== WAITLIST_STORAGE && event.key !== AUTH_STORAGE && event.key !== null) return;
    try {
      const session = await currentSession();
      const username = confirmedUsername(session?.user?.id);
      if (username) {
        setJoined(true, username);
        if (dialog.open && !busy) showConfirmation();
      } else if (!session || account?.id !== session.user?.id) {
        account = undefined;
        setJoined(false);
        if (!done.hidden || !usernameForm.hidden || !retry.hidden) showMethods();
      }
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
      if (homepageStatus.hidden && retry.hidden && usernameForm.hidden) {
        showMethods();
        message('Couldn’t finish sign-in. Try again or continue with email.');
      }
    } else {
      message('Sign-in wasn’t completed. Try again or continue with email.');
    }
  }
  initialize().finally(() => { trigger.hidden = !homepageStatus.hidden; });
})();
