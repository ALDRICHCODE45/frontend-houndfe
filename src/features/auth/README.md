# Auth Feature Module

Inicio de sesión (contraseña y OTP), recuperación de contraseña y selección de sucursal.

## Estructura

```
auth/
├── login/
│   ├── views/LoginView.vue            # Tarjeta única sobre la superficie de página
│   └── components/
│       ├── LoginForm.vue              # Email, contraseña y una acción primaria
│       └── LoginOtpForm.vue           # Código de verificación
├── password/                          # D23: /forgot-password y /reset-password (públicas)
│   ├── api/passwordRecovery.api.ts    # POST /auth/password/forgot y /reset
│   ├── utils/resetToken.ts            # Token del enlace: solo en memoria, fuera de la URL
│   └── views/                         # ForgotPasswordView, ResetPasswordView
├── tenant-selection/                  # Lista de sucursales y "Continuar"
├── styles/auth-visual.css             # Roles --hf-* de login y selección
└── README.md
```

## Diseño

Una tarjeta centrada, sin panel de marca ni texto de ayuda permanente, con una sola acción
primaria por pantalla. Los colores salen de los roles `--hf-*` (ver `docs/design-system.md`).

## Layout System

El router usa `meta.layout` para determinar qué layout renderizar:

- `layout: 'auth'` → AuthLayout (sin sidebar/navbar)
- `layout: 'dashboard'` → DashboardLayout (con sidebar/navbar)

Ver `/src/app/App.vue` para la lógica de switching.

## Recuperar contraseña (D23, handoff 51 §2–§3)

- `/login` enlaza «¿Olvidaste tu contraseña?» a `/forgot-password`, que siempre responde con el
  mismo texto neutro (no revela si la cuenta existe) y explica el 429.
- `/reset-password?token=…`: el guard global guarda el token en memoria y redirige (replace) a
  `/reset-password` sin query antes de hidratar la sesión, así el token nunca queda en la barra,
  en el historial ni en un `redirect`. Recargar la página limpia el token: se muestra «El enlace no
  es válido o ya venció» con el enlace para pedir uno nuevo.
- Éxito → `/login?notice=password-reset` con «Tu contraseña se cambió. Inicia sesión.».
- Nunca se registran (log) contraseñas ni tokens.

## Próximos pasos (TODO)

- [ ] Integrar con sistema de autenticación real (Better Auth, Supabase, etc.)
- [ ] Agregar validación de formulario con Zod + VeeValidate
- [x] Implementar ruta `/forgot-password`
- [ ] Implementar ruta `/signup`
- [ ] Agregar OAuth providers (Google, GitHub, etc.)
- [ ] Agregar manejo de errores y toast notifications
- [ ] Implementar redirect después de login exitoso
