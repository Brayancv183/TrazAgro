import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { api, setToken } from "../api";

type Step = { at: "phone" } | { at: "sms"; phone: string; devCode?: string } | { at: "totp"; ticket: string; enroll?: { secret: string; uri: string } };

/**
 * Two steps: the SMS code (the same as the app) and the code of an authenticator app. The first time, the panel
 * shows the QR to add TrazAgro to Google Authenticator or Microsoft Authenticator.
 */
export function Login({ onIn }: { onIn: () => void }) {
  const [step, setStep] = useState<Step>({ at: "phone" });
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string>();

  useEffect(() => {
    if (step.at === "totp" && step.enroll) QRCode.toDataURL(step.enroll.uri, { margin: 1, width: 400 }).then(setQr).catch(() => setQr(undefined));
  }, [step]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setBusy(true);
    try {
      if (step.at === "phone") {
        const r = await api.requestCode(phone);
        setStep({ at: "sms", phone, devCode: r.devCode });
      } else if (step.at === "sms") {
        const r = await api.verify(step.phone, code);
        setStep({ at: "totp", ticket: r.ticket, enroll: r.enroll });
      } else {
        const r = await api.totp(step.ticket, code);
        setToken(r.token);
        onIn();
        return;
      }
      setCode("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <div className="brand"><img src="/icono.png" alt="" /> <span>Traz<b>Agro</b></span></div>
        <div>
          <h1>Panel de administración</h1>
          <p className="muted small" style={{ margin: "4px 0 0" }}>Solo para el equipo de TrazAgro. Todo lo que hagas aquí queda registrado.</p>
        </div>

        {step.at === "phone" ? (
          <label className="field">Tu celular
            <input className="input" inputMode="tel" autoComplete="tel" autoFocus required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="300 000 0000" />
          </label>
        ) : null}

        {step.at === "sms" ? (
          <>
            <p className="small" style={{ margin: 0 }}>Te enviamos un código por SMS al {step.phone}.</p>
            {step.devCode ? <div className="notice">Modo de prueba: tu código es <b>{step.devCode}</b></div> : null}
            <label className="field">Código del SMS
              <input className="input code" inputMode="numeric" autoComplete="one-time-code" autoFocus required maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
          </>
        ) : null}

        {step.at === "totp" ? (
          <>
            {step.enroll ? (
              <>
                <ol className="steps">
                  <li>Abre <b>Google Authenticator</b> o <b>Microsoft Authenticator</b> en tu celular.</li>
                  <li>Toca <b>+</b> y escanea este código.</li>
                  <li>Escribe aquí los 6 números que te muestra.</li>
                </ol>
                <div className="qr">
                  {qr ? <img src={qr} alt="Código QR para la app autenticadora" /> : null}
                  <span className="small muted">¿No puedes escanear? Escribe esta clave:</span>
                  <span className="secret">{step.enroll.secret.match(/.{1,4}/g)?.join(" ")}</span>
                </div>
              </>
            ) : (
              <p className="small" style={{ margin: 0 }}>Abre tu app autenticadora y escribe el código de <b>TrazAgro</b>.</p>
            )}
            <label className="field">Código de la app autenticadora
              <input className="input code" inputMode="numeric" autoComplete="one-time-code" autoFocus required maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </label>
          </>
        ) : null}

        {error ? <div className="notice error" role="alert">{error}</div> : null}
        <button className="btn" disabled={busy}>{busy ? "Un momento…" : step.at === "phone" ? "Enviarme el código" : step.at === "sms" ? "Seguir" : "Entrar al panel"}</button>
        {step.at !== "phone" ? <button type="button" className="link-btn" style={{ color: "var(--hoja)" }} onClick={() => { setStep({ at: "phone" }); setCode(""); setError(undefined); }}>Empezar de nuevo</button> : null}
      </form>
    </main>
  );
}
