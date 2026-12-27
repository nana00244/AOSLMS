import { useEffect, useRef, useState } from 'react';
import { supabase } from '../supabase';
import schoolSite from '../school-site.json';
import { campusId } from '../currentSchool';
import { Button, Field } from './ui';

type Device = { id: string; friendly_name?: string };
export function MfaSecurity({
  required = false,
  onVerified,
  onSignOut,
}: {
  required?: boolean;
  onVerified?: () => Promise<void>;
  onSignOut?: () => Promise<void>;
}) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [selected, setSelected] = useState('');
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const codeInput = useRef<HTMLInputElement>(null);
  // Replacing the login page can retain its scroll position. Bring the required
  // second step into view, including when the phone keyboard shortens the viewport.
  useEffect(() => {
    if (required && ready && devices.length > 0 && !setup) {
      codeInput.current?.focus();
      codeInput.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [required, ready, devices.length, setup]);
  async function load() {
    const { data, error } = await supabase!.auth.mfa.listFactors();
    if (error) throw error;
    const verified = data.totp.filter((factor) => factor.status === 'verified');
    setDevices(verified);
    setSelected((current) =>
      verified.some((f) => f.id === current) ? current : verified[0]?.id || '',
    );
    setReady(true);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Unable to verify your authenticator. Please retry.',
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void run(load);
  }, []);
  async function enroll() {
    // An interrupted setup cannot be resumed because its secret is never persisted by the app.
    const listed = await supabase!.auth.mfa.listFactors();
    if (listed.error) throw listed.error;
    for (const factor of listed.data.all.filter(
      (f) => f.factor_type === 'totp' && f.status === 'unverified',
    )) {
      const removed = await supabase!.auth.mfa.unenroll({ factorId: factor.id });
      if (removed.error) throw removed.error;
    }
    const { data, error } = await supabase!.auth.mfa.enroll({
      factorType: 'totp',
      issuer: campusId ? 'School ' + campusId.slice(0, 8) : schoolSite.brand + ' School',
      friendlyName: `Authenticator ${new Date().toISOString()}`,
    });
    if (error) throw error;
    setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    setCode('');
  }
  return (
    <section className="mfa-security" aria-label="Account security">
      {required ? <h1>Verify your sign-in</h1> : <h2>Authenticator security</h2>}
      <p>
        {required
          ? 'Verify an authenticator before opening school records. On your first visit, set one up below.'
          : 'Keep a backup authenticator on another device so you can recover access.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!ready &&
        (busy ? (
          <p role="status">Checking authenticators…</p>
        ) : (
          <Button onClick={() => void run(load)}>Retry</Button>
        ))}
      {ready && (
        <>
          {setup ? (
            <div className="mfa-setup">
              <h2>Set up an authenticator</h2>
              <p>Scan this QR code with your authenticator app. Keep the setup key private.</p>
              <img
                className="mfa-qr"
                src={
                  setup.qr.startsWith('data:image/svg+xml')
                    ? setup.qr
                    : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(setup.qr)}`
                }
                alt="Authenticator setup QR code"
              />
              <details>
                <summary>Enter a setup key instead</summary>
                <code className="mfa-secret">{setup.secret}</code>
              </details>
            </div>
          ) : (
            devices.length > 0 && (
              <Field label="Authenticator">
                <select
                  value={selected}
                  onChange={(event) => setSelected(event.target.value)}
                  disabled={busy}
                >
                  {devices.map((device, index) => (
                    <option key={device.id} value={device.id}>
                      {device.friendly_name || `Authenticator ${index + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            )
          )}
          {(setup || (required && devices.length > 0)) && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const result = await supabase!.auth.mfa.challengeAndVerify({
                    factorId: setup?.id || selected,
                    code,
                  });
                  if (result.error) throw result.error;
                  setSetup(null);
                  setCode('');
                  await load();
                  if (onVerified) await onVerified();
                  setMessage('Authenticator verified. Add a backup device before you need it.');
                });
              }}
            >
              <Field label="Six-digit authenticator code">
                <input
                  ref={codeInput}
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  required
                  maxLength={6}
                />
              </Field>
              <Button type="submit" disabled={busy || code.length !== 6}>
                {busy ? 'Verifying…' : 'Verify authenticator'}
              </Button>
            </form>
          )}
          {!setup && (!required || devices.length === 0) && (
            <Button disabled={busy} onClick={() => void run(enroll)}>
              {devices.length ? 'Add backup authenticator' : 'Set up authenticator'}
            </Button>
          )}
          {setup && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await supabase!.auth.mfa.unenroll({ factorId: setup.id });
                  if (result.error) throw result.error;
                  setSetup(null);
                  setCode('');
                  await load();
                })
              }
            >
              Cancel setup
            </Button>
          )}
          {!required && !setup && devices.length > 1 && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => {
                if (
                  !window.confirm(
                    'Remove the selected authenticator? Keep your other device available.',
                  )
                )
                  return;
                void run(async () => {
                  const result = await supabase!.auth.mfa.unenroll({ factorId: selected });
                  if (result.error) throw result.error;
                  await load();
                });
              }}
            >
              Remove selected authenticator
            </Button>
          )}
          <p>
            If you lose every authenticator, contact the school system owner for an identity-checked
            MFA reset. A password reset alone does not remove MFA.
          </p>
        </>
      )}
      {onSignOut && (
        <Button variant="secondary" disabled={busy} onClick={() => void run(onSignOut)}>
          Sign out
        </Button>
      )}
    </section>
  );
}
