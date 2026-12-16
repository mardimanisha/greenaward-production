/** @gaf/ui: Green Award brand, theme tokens, form components and account screens. */
export const BRAND = {
  navy: '#003767',
  blue: '#0081C6',
  lime: '#9DAD20',
  red: '#EE3D42',
  light: '#F2F5FC',
} as const;

/** Each team works in its own workspace with its own accent colour. */
export const WORKSPACE_ACCENT = { sea: BRAND.blue, inland: BRAND.lime } as const;

export { Field, SelectField } from './forms/Field';
export { PasswordField } from './forms/PasswordField';
export { CodeInput } from './forms/CodeInput';
export { ErrorSummary, FormAlert } from './forms/ErrorSummary';
export { AuthShell, AuthHeading } from './auth/AuthShell';
export { SignInScreen } from './auth/SignInScreen';
export { VerifyCodeScreen } from './auth/VerifyCodeScreen';
export { ForgotPasswordScreen, ResetPasswordScreen } from './auth/PasswordResetScreens';
