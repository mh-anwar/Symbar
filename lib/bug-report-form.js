// The "Report a bug" form (lib/bug-report.js), mounted in Settings. Text is
// set with textContent only.

import {
  EMAIL_MAX,
  MESSAGE_MAX,
  checkBugReport,
  readBugDraft,
  saveBugDraft,
  sendBugReport,
} from './bug-report.js';

function el(tag, props = {}) {
  return Object.assign(document.createElement(tag), props);
}

export function mountBugReportForm(container, source) {
  const id = (name) => `bug-${source}-${name}`;

  const form = el('form', { className: 'bug-form', noValidate: true });
  const messageLabel = el('label', { htmlFor: id('message'), textContent: 'What happened?' });
  const message = el('textarea', {
    id: id('message'),
    rows: 5,
    maxLength: MESSAGE_MAX,
    placeholder: 'For example: clicking é in Google Docs copies it instead of typing it',
  });
  const emailLabel = el('label', { htmlFor: id('email'), textContent: 'Your email (optional)' });
  const email = el('input', {
    id: id('email'),
    type: 'email',
    maxLength: EMAIL_MAX,
    autocomplete: 'email',
    placeholder: 'Only if you want a reply',
  });
  const note = el('p', {
    id: id('note'),
    className: 'bug-note',
    textContent:
      'Your Symbar version, browser and a few settings (theme, quick popup on or off) go with it. Never your custom symbols or the pages you visit.',
  });
  message.setAttribute('aria-describedby', note.id);
  const send = el('button', { type: 'submit', className: 'btn primary', textContent: 'Send' });
  const status = el('p', { className: 'bug-status' });
  status.setAttribute('role', 'status');

  form.append(messageLabel, message, emailLabel, email, note, send, status);
  container.replaceChildren(form);

  readBugDraft().then((draft) => {
    if (!message.value) message.value = draft.message;
    if (!email.value) email.value = draft.email;
  });
  let saveTimer;
  const saveDraft = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveBugDraft({ message: message.value, email: email.value }).catch(() => undefined);
    }, 300);
  };
  message.addEventListener('input', saveDraft);
  email.addEventListener('input', saveDraft);

  const setStatus = (text, kind) => {
    status.textContent = text;
    status.dataset.kind = kind;
  };

  let sending = false;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (sending) return;
    const input = { message: message.value, email: email.value, source };
    const check = checkBugReport(input);
    message.removeAttribute('aria-invalid');
    email.removeAttribute('aria-invalid');
    if (!check.ok) {
      const field = check.error === 'message' ? message : email;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      setStatus(
        check.error === 'message'
          ? 'Write a few words about what happened first.'
          : "That email address doesn't look right.",
        'error',
      );
      return;
    }
    sending = true;
    send.disabled = true;
    send.textContent = 'Sending…';
    setStatus('', '');
    sendBugReport(input)
      .then(async (ok) => {
        if (ok) {
          clearTimeout(saveTimer);
          message.value = '';
          email.value = '';
          await saveBugDraft({ message: '', email: '' }).catch(() => undefined);
          setStatus('Thanks, got it.', 'ok');
        } else {
          setStatus("That didn't go through. Check your connection and try again.", 'error');
        }
      })
      .finally(() => {
        sending = false;
        send.disabled = false;
        send.textContent = 'Send';
      });
  });

  return { focus: () => message.focus() };
}
