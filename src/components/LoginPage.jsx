// =============================================================================
// src/components/LoginPage.jsx
// =============================================================================
// Pagina de acceso con split layout. Mejoras:
//   - Show/hide password (icono de ojo)
//   - Password strength meter (modo registro)
//   - Checkbox "Recordarme"
//   - Magic link (login sin contrasena por email)
//   - "Olvide mi contrasena" (envia email de recuperacion)
// =============================================================================

import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Mail,

  ShieldCheck,
  Sparkles,
  User,
  Hash,
  Briefcase,
  UserPlus,
  X,
} from 'lucide-react';
import {
  signInWithEmail,
  signUpWithEmail,
  sendPasswordReset,
  confirmSignUpEmail,
  verifyRecoveryCode,
  updatePassword,
  signInWithGoogle
} from '../services/authService';

const REMEMBER_KEY = 'lusti-remember-me';
const EMAIL_KEY = 'lusti-last-email';

const LoginPage = ({ onLogin, onBack }) => {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'confirm'
  const [code, setCode] = useState('');
  const [email, setEmail] = useState(() => {
    try {
      return window.localStorage.getItem(EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [company, setCompany] = useState('');
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return window.localStorage.getItem(REMEMBER_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isRegistering = mode === 'register';
  const isConfirming = mode === 'confirm';
  const isRecoverConfirming = mode === 'recover_confirm';
  const isResettingPassword = mode === 'reset_password';
  const isForgotPassword = mode === 'forgot_password';

  const passwordStrength = useMemo(() => {
    return evaluatePasswordStrength(password);
  }, [password]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (isRegistering && password !== confirmPassword) {
      setError('Las claves no coinciden.');
      return;
    }

    if (password.length < 6) {
      setError('La clave debe tener al menos 6 caracteres.');
      return;
    }

    setIsSubmitting(true);

    try {
      // Marca que el auth se disparo desde esta pestana para que el
      // handler global de auth no muestre el overlay de "sesion duplicada".
      try {
        window.sessionStorage.setItem('lusti_self_auth', '1');
      } catch {
        /* noop */
      }

      if (isRegistering) {
        if (!fullName.trim() || !dni.trim()) {
          setError('El nombre completo y el DNI son obligatorios.');
          setIsSubmitting(false);
          return;
        }

        const result = await signUpWithEmail({ email, password, fullName, dni, company });

        // Si el usuario ya existe en Supabase, retorna user con identities vacio y session null
        if (result.user && (!result.user.identities || result.user.identities.length === 0)) {
          setError('Este correo ya está registrado en LUSTI. Por favor, inicia sesión con tu contraseña o recupérala si la olvidaste.');
          setIsSubmitting(false);
          return;
        }

        // Si result.session es null, significa que Supabase requiere confirmacion de email
        if (!result.session) {
          setNotice('Te enviamos un código de 6 dígitos al correo. Ingrésalo para verificar tu cuenta.');
          setMode('confirm');
          return;
        }

        persistSessionPrefs();
        onLogin(result.session);
        return;
      } else if (isConfirming) {
        try {
          await confirmSignUpEmail({ email, code });
          setNotice('¡Cuenta verificada exitosamente! Ahora puedes iniciar sesión.');
          setMode('login');
        } catch (err) {
          setError(err.message);
        } finally {
          setIsSubmitting(false);
        }
        return;
      } else if (isRecoverConfirming) {
        try {
          window.sessionStorage.setItem('lusti_reset_pending', '1');
          await verifyRecoveryCode({ email, code });
          setNotice('Código verificado. Ingresa tu nueva contraseña.');
          setMode('reset_password');
        } catch (err) {
          window.sessionStorage.removeItem('lusti_reset_pending');
          setError(err.message);
        } finally {
          setIsSubmitting(false);
        }
        return;
      } else if (isForgotPassword) {
        if (!email) {
          setError('Ingresa tu correo para recuperar la clave.');
          setIsSubmitting(false);
          return;
        }
        try {
          await sendPasswordReset({ email });
          setNotice('Te enviamos un código al correo para restablecer tu clave.');
          setMode('recover_confirm');
        } catch (err) {
          setError(err.message);
        } finally {
          setIsSubmitting(false);
        }
        return;
      } else if (isResettingPassword) {
        if (password !== confirmPassword) {
          setError('Las claves no coinciden.');
          return;
        }
        if (password.length < 6) {
          setError('La clave debe tener al menos 6 caracteres.');
          return;
        }
        try {
          await updatePassword({ password });
          window.sessionStorage.removeItem('lusti_reset_pending');
          const session = await signInWithEmail({ email, password });
          persistSessionPrefs();
          onLogin(session);
        } catch (err) {
          window.sessionStorage.removeItem('lusti_reset_pending');
          setError(err.message);
        } finally {
          setIsSubmitting(false);
        }
        return;
      } else {
        const session = await signInWithEmail({ email, password });
        persistSessionPrefs();
        onLogin(session);
      }
    } catch (authError) {
      try {
        window.sessionStorage.removeItem('lusti_self_auth');
      } catch {
        /* noop */
      }
      setError(getFriendlyAuthError(authError.message));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    try {
      setIsSubmitting(true);
      await signInWithGoogle();
      // Supabase OAuth redirects to Google, so we don't need to do anything else here
    } catch (err) {
      setError(err.message);
      setIsSubmitting(false);
    }
  };

  const persistSessionPrefs = () => {
    try {
      window.localStorage.setItem(REMEMBER_KEY, rememberMe ? '1' : '0');
      window.localStorage.setItem(EMAIL_KEY, email);
    } catch {
      /* noop */
    }
  };

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setNotice('');
  };

  return (
    <div className="min-h-screen overflow-hidden bg-brand-black font-sans text-brand-ivory">
      <div className="grid min-h-screen lg:grid-cols-[0.92fr_1.08fr]">
        <section className="relative flex flex-col justify-center border-r border-white/[0.06] bg-brand-black px-6 py-8 sm:px-10 lg:px-16 xl:px-24">
          <div className="mx-auto w-full max-w-md">
            <button
              onClick={onBack}
              className="group mb-10 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.26em] text-brand-accent/45 transition-colors hover:text-brand-gold"
            >
              <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
              Volver al inicio
            </button>

            <div className="mb-8 flex items-center gap-4">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.1] bg-white p-1 shadow-md">
                <img src="/logo.jpg" alt="LUSTI" className="h-full w-full object-contain" />

              </div>
              <div>
                <p className="font-serif text-2xl font-bold tracking-tight">LUSTI</p>
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-brand-gold">Portal seguro</p>
              </div>
            </div>

            <div className="mb-8">
              <h2 className="text-4xl font-serif font-medium tracking-tight text-brand-ivory">
                {isRegistering
                  ? 'Crea tu espacio legal'
                  : isForgotPassword
                    ? 'Recuperar clave'
                    : isConfirming || isRecoverConfirming
                      ? 'Verifica tu identidad'
                      : isResettingPassword
                        ? 'Nueva contraseña'
                        : 'Accede a tu estudio'}
              </h2>
              <p className="mt-4 text-sm font-light leading-6 text-brand-accent/65">
                {isRegistering
                  ? 'Activa una cuenta para probar expedientes, documentos e IA contextual.'
                  : isForgotPassword
                    ? 'Ingresa tu correo profesional y te enviaremos un código para restablecer tu contraseña.'
                    : isConfirming || isRecoverConfirming
                      ? 'Ingresa el código de 6 dígitos que te enviamos por correo.'
                      : isResettingPassword
                        ? 'Ingresa una nueva contraseña segura para tu cuenta.'
                        : 'Ingresa para continuar con expedientes, documentos, plazos y asistentes IA.'}
              </p>
            </div>

            <div className="mb-6 grid grid-cols-2 rounded-xl border border-white/[0.06] bg-white/[0.02] p-1">
              <ModeButton active={mode === 'login'} onClick={() => switchMode('login')}>
                Iniciar sesion
              </ModeButton>
              <ModeButton active={mode === 'register'} onClick={() => switchMode('register')}>
                Crear cuenta
              </ModeButton>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              {!isConfirming && !isRecoverConfirming && !isResettingPassword && (
                <Field
                  icon={Mail}
                  label="Correo profesional"
                  type="email"
                  value={email}
                  onChange={setEmail}
                  placeholder="usuario@firma.com"
                  autoComplete="email"
                />
              )}

              {(isConfirming || isRecoverConfirming) && (
                <Field
                  icon={Hash}
                  label="Código de verificación"
                  type="text"
                  value={code}
                  onChange={setCode}
                  placeholder="123456"
                  autoComplete="off"
                />
              )}

              {(!isConfirming && !isRecoverConfirming && !isForgotPassword) && (
                <PasswordField
                  label="Clave de acceso"
                  value={password}
                  onChange={setPassword}
                  placeholder="********"
                  show={showPassword}
                  onToggleShow={() => setShowPassword((v) => !v)}
                  strength={(isRegistering || isResettingPassword) ? passwordStrength : null}
                  autoComplete={isRegistering || isResettingPassword ? 'new-password' : 'current-password'}
                />
              )}

              {(isRegistering || isResettingPassword) && (
                <>
                  <Field
                    icon={Lock}
                    label="Confirmar clave"
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="********"
                    autoComplete="new-password"
                  />
                  {isRegistering && (
                    <>
                      <Field
                        icon={User}
                        label="Nombre Completo"
                        type="text"
                        value={fullName}
                        onChange={setFullName}
                        placeholder="Ej. Maria Lopez"
                        autoComplete="name"
                      />
                      <Field
                        icon={Hash}
                        label="DNI"
                        type="text"
                        value={dni}
                        onChange={setDni}
                        placeholder="Ej. 12345678"
                        autoComplete="off"
                      />
                      <Field
                        icon={Briefcase}
                        label="Estudio / Empresa (Opcional)"
                        type="text"
                        value={company}
                        onChange={setCompany}
                        placeholder="Ej. Lopez & Asociados"
                        autoComplete="organization"
                      />
                    </>
                  )}
                </>
              )}

              {!isRegistering && !isConfirming && !isRecoverConfirming && !isResettingPassword && !isForgotPassword && (
                <div className="flex items-center justify-between text-[11px]">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-brand-accent/65">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-white/[0.15] bg-white/[0.02] text-brand-gold focus:ring-brand-gold focus:ring-offset-0"
                    />
                    Recordarme en este equipo
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot_password')}
                    disabled={isSubmitting}
                    className="text-brand-gold/80 transition-colors hover:text-brand-gold disabled:opacity-50"
                  >
                    Olvide mi clave
                  </button>
                </div>
              )}

              {notice && (
                <div className="flex gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/10 p-4 text-[12px] leading-5 text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  {notice}
                </div>
              )}

              {error && (
                <div className="flex gap-3 rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-[12px] leading-5 text-red-400">
                  <X className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="group flex w-full items-center justify-center gap-3 rounded-lg bg-brand-gold py-5 font-bold tracking-tight text-brand-black transition-colors hover:bg-brand-ivory active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting
                  ? 'Enviando...'
                  : isForgotPassword
                    ? 'Enviar código'
                    : isConfirming || isRecoverConfirming
                      ? 'Verificar código'
                      : isResettingPassword
                        ? 'Actualizar clave'
                        : isRegistering
                          ? 'Crear cuenta'
                          : 'Entrar al workspace'}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </button>

              {(!isConfirming && !isRecoverConfirming && !isResettingPassword && isRegistering) && (
                <button
                  type="button"
                  onClick={() => switchMode('confirm')}
                  className="mt-4 flex w-full items-center justify-center text-[12px] text-brand-gold/80 hover:text-brand-gold"
                >
                  ¿Ya tienes un código? Verifícalo aquí
                </button>
              )}

              {(!isConfirming && !isRecoverConfirming && !isResettingPassword && !isForgotPassword) && (
                <>
                  <div className="relative mt-6 flex items-center justify-center">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-white/[0.06]"></div>
                    </div>
                    <div className="relative bg-brand-black px-4 text-[11px] font-medium uppercase tracking-widest text-brand-accent/50">
                      O continuar con
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={isSubmitting}
                    className="flex w-full items-center justify-center gap-3 rounded-lg border border-white/[0.08] bg-white/[0.02] py-4 text-sm font-medium text-brand-ivory transition-colors hover:bg-white/[0.06] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <svg className="h-5 w-5" viewBox="0 0 24 24">
                      <path
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        fill="#4285F4"
                      />
                      <path
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        fill="#34A853"
                      />
                      <path
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                        fill="#FBBC05"
                      />
                      <path
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                        fill="#EA4335"
                      />
                    </svg>
                    Google
                  </button>
                </>
              )}

            </form>

            <div className="mt-8 rounded-lg border border-white/[0.06] bg-white/[0.02] p-5">
              <p className="text-xs leading-6 text-brand-accent/55">
                {isRegistering
                  ? 'La cuenta queda lista para conectarse luego a una firma, roles y permisos por organizacion.'
                  : 'Acceso seguro cifrado. La sesión abre el panel privado de inteligencia legal.'}
              </p>
            </div>
          </div>
        </section>

        <section className="relative hidden overflow-hidden lg:block login-hero-showcase">
          <img
            src="/Lega2.jpeg"
            alt="Firma legal usando LUSTI"
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover opacity-85 animate-image-zoom"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/50 via-slate-950/25 to-transparent"></div>
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/60 via-transparent to-transparent"></div>

          <div className="relative z-10 flex h-full flex-col justify-between p-12 xl:p-16">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-3 rounded-full border border-blue-400/30 bg-black/50 px-4 py-2 backdrop-blur-md">
                <img src="/logo.jpg" alt="LUSTI" className="h-4 w-4 rounded-full object-cover" />
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-blue-400">Legal Intelligence</span>
              </div>
              <span className="rounded-full border border-emerald-400/30 bg-black/50 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-300 backdrop-blur-md">
                Workspace activo
              </span>
            </div>

            <div className="max-w-2xl rounded-2xl border border-white/15 bg-brand-black/60 p-8 shadow-2xl backdrop-blur-md hero-glass-card">
              <h3 className="text-5xl font-serif font-medium leading-tight text-white drop-shadow-lg">
                Expedientes, documentos y plazos listos para decidir mejor.
              </h3>
              <p className="mt-5 max-w-xl text-base font-light leading-7 text-slate-300">
                La primera impresion debe sentirse como una herramienta que un estudio legal podria usar manana: clara, sobria y orientada a resultados.
              </p>
            </div>

            <div className="grid max-w-3xl grid-cols-3 gap-4">
              <Signal icon={FileText} label="Documentos" value="Lectura asistida" />
              <Signal icon={Bot} label="IA legal" value="Contexto por caso" />
              <Signal icon={ShieldCheck} label="Control" value="Datos privados" />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

const ModeButton = ({ active, children, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className={`rounded-lg px-4 py-3 text-[10px] font-bold uppercase tracking-[0.16em] transition-all ${active
        ? 'bg-brand-ivory text-brand-black'
        : 'text-brand-accent/45 hover:bg-white/[0.04] hover:text-brand-ivory'
      }`}
  >
    {children}
  </button>
);

const Field = ({ icon: Icon, label, type, value, onChange, placeholder, autoComplete }) => (
  <div className="space-y-3">
    <label className="ml-1 text-[10px] font-bold uppercase tracking-[0.2em] text-brand-gold">{label}</label>
    <div className="group relative">
      <Icon className="absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-accent/25 transition-all group-focus-within:text-brand-gold" />
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/[0.06] bg-white/[0.025] py-4 pl-14 pr-5 font-light text-brand-ivory transition-all duration-300 placeholder:text-brand-accent/18 focus:border-brand-gold/40 focus:bg-white/[0.045] focus:outline-none focus:ring-1 focus:ring-brand-gold/30 focus:shadow-[0_0_15px_rgba(228,228,231,0.1)] hover:border-white/[0.12]"
        placeholder={placeholder}
        autoComplete={autoComplete}
        required
      />
    </div>
  </div>
);

const PasswordField = ({ label, value, onChange, placeholder, show, onToggleShow, strength, autoComplete }) => (
  <div className="space-y-3">
    <label className="ml-1 text-[10px] font-bold uppercase tracking-[0.2em] text-brand-gold">{label}</label>
    <div className="group relative">
      <Lock className="absolute left-5 top-1/2 h-4 w-4 -translate-y-1/2 text-brand-accent/25 transition-all group-focus-within:text-brand-gold" />
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-white/[0.06] bg-white/[0.025] py-4 pl-14 pr-14 font-light text-brand-ivory transition-all duration-300 placeholder:text-brand-accent/18 focus:border-brand-gold/40 focus:bg-white/[0.045] focus:outline-none focus:ring-1 focus:ring-brand-gold/30 focus:shadow-[0_0_15px_rgba(228,228,231,0.1)] hover:border-white/[0.12]"
        placeholder={placeholder}
        autoComplete={autoComplete}
        required
      />
      <button
        type="button"
        onClick={onToggleShow}
        tabIndex={-1}
        className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-brand-accent/40 transition-colors hover:bg-white/[0.05] hover:text-brand-ivory"
        aria-label={show ? 'Ocultar clave' : 'Mostrar clave'}
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
    {strength && value.length > 0 && (
      <PasswordStrength strength={strength} />
    )}
  </div>
);

const PasswordStrength = ({ strength }) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-[10px]">
      <span className="text-brand-accent/50">Fuerza de la clave</span>
      <span className={`font-semibold ${strength.textClass}`}>{strength.label}</span>
    </div>
    <div className="flex h-1.5 gap-1">
      {[0, 1, 2, 3].map((idx) => (
        <div
          key={idx}
          className={`flex-1 rounded-full transition-colors ${idx < strength.score ? strength.barClass : 'bg-white/[0.06]'
            }`}
        />
      ))}
    </div>
    {strength.suggestions.length > 0 && (
      <ul className="space-y-0.5 pt-1 text-[10px] text-brand-accent/55">
        {strength.suggestions.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={`h-1 w-1 rounded-full ${strength.dotClass}`} />
            {s}
          </li>
        ))}
      </ul>
    )}
  </div>
);

const evaluatePasswordStrength = (pwd = '') => {
  if (!pwd) {
    return { score: 0, label: '', suggestions: [], barClass: '', textClass: '', dotClass: '' };
  }
  let score = 0;
  const suggestions = [];
  if (pwd.length >= 8) score += 1; else suggestions.push('Usa al menos 8 caracteres');
  if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score += 1; else suggestions.push('Combina mayusculas y minusculas');
  if (/\d/.test(pwd)) score += 1; else suggestions.push('Incluye al menos un numero');
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1; else suggestions.push('Agrega un simbolo (!@#$, etc.)');

  const levels = [
    { label: 'Debil', barClass: 'bg-red-500', textClass: 'text-red-300', dotClass: 'bg-red-400' },
    { label: 'Aceptable', barClass: 'bg-amber-500', textClass: 'text-amber-300', dotClass: 'bg-amber-400' },
    { label: 'Buena', barClass: 'bg-sky-500', textClass: 'text-sky-300', dotClass: 'bg-sky-400' },
    { label: 'Fuerte', barClass: 'bg-emerald-500', textClass: 'text-emerald-300', dotClass: 'bg-emerald-400' },
  ];
  return { score, ...levels[Math.max(0, score - 1)] || levels[0], suggestions };
};

const Signal = ({ icon: Icon, label, value }) => (
  <div className="rounded-xl border border-white/15 bg-brand-black/70 p-4 backdrop-blur-md hero-signal-card">
    <Icon className="mb-4 h-5 w-5 text-amber-400" />
    <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-300 hero-signal-label">{label}</p>
    <p className="mt-2 text-sm font-semibold text-white hero-signal-value">{value}</p>
  </div>
);

const getFriendlyAuthError = (message = '') => {
  const normalized = message.toLowerCase();
  if (normalized.includes('invalid login credentials')) {
    return 'Correo o clave incorrectos.';
  }
  if (normalized.includes('already registered') || normalized.includes('user already registered')) {
    return 'Este correo ya tiene una cuenta. Intenta iniciar sesion.';
  }
  if (normalized.includes('email not confirmed')) {
    return 'Debes confirmar tu correo antes de iniciar sesion.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Demasiados intentos. Espera unos minutos.';
  }
  if (normalized.includes('email rate limit')) {
    return 'Demasiados envios a este correo. Espera unos minutos.';
  }
  return message || 'No se pudo completar la operacion.';
};

export default LoginPage;
