# Supabase Auth email templates for Al Syed Business Suite

The application sends owner invitations through Supabase Auth. No permanent password is generated or emailed. Supabase sends a one-time invitation link; the owner opens the link and chooses a password on the Al Syed Business Suite password-setup screen.

## 1. Invite User template (manual registration and invited staff)

First configure a custom SMTP sender if this project is on the Free plan and was created on or after June 3, 2026; Supabase restricts editing hosted email templates on those projects while built-in email delivery is enabled. Then open **Authentication → Email Templates → Invite User** and use this HTML body. Suggested subject: **Your Al Syed Business Suite shop account is ready**.

```html
<div style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
    <div style="padding:28px 32px;background:#0f172a;color:#ffffff">
      <div style="font-size:12px;letter-spacing:2px;font-weight:bold;color:#99f6e4">AL SYED GROUP</div>
      <h1 style="margin:10px 0 0;font-size:25px">Welcome to Al Syed Business Suite</h1>
    </div>
    <div style="padding:30px 32px">
      <p style="font-size:16px">Assalam-o-Alaikum {{ .Data.full_name }},</p>
      <p>Your shop <strong>{{ .Data.business_name }}</strong> has been registered on Al Syed Business Suite.</p>
      <p><strong>Subscription:</strong> {{ .Data.subscription_plan }} · {{ .Data.subscription_duration_days }} days</p>
      <p>To activate your owner login, securely set a password using the button below. This one-time invitation link is personal to your email address.</p>
      <p style="margin:28px 0">
        <a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 22px;border-radius:9px;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:bold">Set My Password</a>
      </p>
      <p style="font-size:13px;color:#475569">After setting your password, return to Al Syed Business Suite and sign in with this email address. Never share your invitation link or password.</p>
      <p style="font-size:13px;color:#64748b">If you were not expecting this invitation, you can ignore this email.</p>
    </div>
    <div style="padding:18px 32px;background:#f8fafc;color:#64748b;font-size:12px">
      Al Syed Group · Al Syed Business Suite<br/>Professional business management for your shop.
    </div>
  </div>
</div>
```

## 2. Confirm Signup template (online self-registration)

In **Authentication → Email Templates → Confirm signup**, use this body so online owner registration keeps a matching welcome/confirmation message. Suggested subject: **Confirm your Al Syed Business Suite account**.

```html
<div style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
    <div style="padding:28px 32px;background:#0f172a;color:#ffffff">
      <div style="font-size:12px;letter-spacing:2px;font-weight:bold;color:#99f6e4">AL SYED GROUP</div>
      <h1 style="margin:10px 0 0;font-size:25px">Confirm your business account</h1>
    </div>
    <div style="padding:30px 32px">
      <p>Assalam-o-Alaikum {{ .Data.full_name }},</p>
      <p>Thank you for registering <strong>{{ .Data.business_name }}</strong> with Al Syed Business Suite.</p>
      <p>Confirm your email address to continue to your business workspace.</p>
      <p style="margin:28px 0">
        <a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 22px;border-radius:9px;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:bold">Confirm Email & Continue</a>
      </p>
      <p style="font-size:13px;color:#64748b">If you did not create this account, ignore this email.</p>
    </div>
    <div style="padding:18px 32px;background:#f8fafc;color:#64748b;font-size:12px">Al Syed Group · Al Syed Business Suite</div>
  </div>
</div>
```

## 3. Reset Password template (recovery if an owner accepted an invite but did not finish password setup)

In **Authentication → Email Templates → Reset Password**, use this body so a confirmed owner who has not signed in can receive a fresh secure password-setup link:

```html
<div style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden">
    <div style="padding:28px 32px;background:#0f172a;color:#ffffff">
      <div style="font-size:12px;letter-spacing:2px;font-weight:bold;color:#99f6e4">AL SYED GROUP</div>
      <h1 style="margin:10px 0 0;font-size:25px">Set your Al Syed account password</h1>
    </div>
    <div style="padding:30px 32px">
      <p>Assalam-o-Alaikum,</p>
      <p>Use the secure one-time link below to set or finish setting your Al Syed Business Suite password.</p>
      <p style="margin:28px 0">
        <a href="{{ .ConfirmationURL }}" style="display:inline-block;padding:14px 22px;border-radius:9px;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:bold">Set My Password</a>
      </p>
      <p style="font-size:13px;color:#64748b">If you did not request this link, ignore this email. Never share the link or your password.</p>
    </div>
    <div style="padding:18px 32px;background:#f8fafc;color:#64748b;font-size:12px">Al Syed Group · Al Syed Business Suite</div>
  </div>
</div>
```

## Delivery requirements

- Supabase Auth must have the GitHub Pages application URL in its allowed redirect URLs:
  `https://assyed159-lab.github.io/al-syed-business-suite/`
- Configure a custom SMTP provider in **Authentication → SMTP Settings** before customer launch. On Free projects created on or after June 3, 2026, custom SMTP (or an Auth Send Email hook / plan upgrade) is also required to edit hosted templates. The built-in Supabase mail service has restrictive production sending limits.
- Supabase invitation links expire after the project's Email OTP Expiration setting (one hour by default). Owners should open the invitation promptly; the Super Admin may resend an invitation if the link expires.
- Keep `SUPABASE_SERVICE_ROLE_KEY` only in Supabase Edge Function secrets. Never add it to Vite environment variables or browser code.
- The Edge Function sets the invitation redirect URL to the app URL unless `MANUAL_SHOP_INVITE_REDIRECT_URL` is configured as an Edge Function secret.
