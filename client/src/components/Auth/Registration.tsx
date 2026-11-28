import React, { useContext, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { loginPage } from 'librechat-data-provider';
import { Turnstile } from '@marsidev/react-turnstile';
import { useNavigate, useOutletContext, useLocation } from 'react-router-dom';
import { useRegisterUserMutation } from 'librechat-data-provider/react-query';
import {
  ThemeContext,
  SecretInput,
  Spinner,
  Button,
  Input,
  isDark,
  floatingLabel,
} from '@librechat/client';
import type { TRegisterUser, TError } from 'librechat-data-provider';
import type { TLoginLayoutContext } from '~/common';
import { useLocalize, TranslationKeys } from '~/hooks';
import { ErrorMessage } from './ErrorMessage';
import LegalConsent from './LegalConsent';

const Registration: React.FC = () => {
  const navigate = useNavigate();
  const localize = useLocalize();
  const { theme } = useContext(ThemeContext);
  const { startupConfig, startupConfigError, isFetching } = useOutletContext<TLoginLayoutContext>();

  const {
    watch,
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TRegisterUser & { emailCode?: string }>({ mode: 'onChange' });
  const password = watch('password');

  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [countdown, setCountdown] = useState<number>(3);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const token = queryParams.get('token');
  const [inviteCode, setInviteCode] = useState(() => (queryParams.get('ref') || '').toUpperCase());
  const [requireInviteCode, setRequireInviteCode] = useState(false);
  const [requireEmailCode, setRequireEmailCode] = useState(false);
  const [codeSending, setCodeSending] = useState(false);
  const [codeCooldown, setCodeCooldown] = useState(0);
  const validTheme = isDark(theme) ? 'dark' : 'light';

  useEffect(() => {
    fetch('/billing/public-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => {
        if (cfg && typeof cfg.requireInviteCode === 'boolean') {
          setRequireInviteCode(cfg.requireInviteCode);
        }
        if (cfg && typeof cfg.requireEmailCode === 'boolean') {
          setRequireEmailCode(cfg.requireEmailCode);
        }
      })
      .catch(() => {});
  }, []);

  // Resend-cooldown ticker; parks at 0 so the button re-enables itself.
  useEffect(() => {
    if (codeCooldown <= 0) return;
    const timer = setInterval(() => setCodeCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [codeCooldown]);

  // only require captcha if we have a siteKey
  const requireCaptcha = Boolean(startupConfig?.turnstile?.siteKey);

  const registerUser = useRegisterUserMutation({
    onMutate: () => {
      setIsSubmitting(true);
    },
    onSuccess: () => {
      setIsSubmitting(false);
      setCountdown(3);
      const timer = setInterval(() => {
        setCountdown((prevCountdown) => {
          if (prevCountdown <= 1) {
            clearInterval(timer);
            navigate('/c/new', { replace: true });
            return 0;
          } else {
            return prevCountdown - 1;
          }
        });
      }, 1000);
    },
    onError: (error: unknown) => {
      setIsSubmitting(false);
      if ((error as TError).response?.data?.message) {
        setErrorMessage((error as TError).response?.data?.message ?? '');
      }
    },
  });

  const renderInput = (id: string, label: TranslationKeys, type: string, validation: object) => {
    const fieldLabel = localize(label);
    const field = register(
      id as 'name' | 'email' | 'username' | 'password' | 'confirm_password',
      validation,
    );

    return (
      <div className="mb-4">
        <div className="relative">
          {type === 'password' ? (
            <SecretInput
              colorTransition
              id={id}
              autoComplete={id}
              aria-label={fieldLabel}
              {...field}
              aria-invalid={!!errors[id]}
              variant="floating"
              placeholder=" "
              data-testid={id}
              label={fieldLabel}
            />
          ) : (
            <>
              <Input
                colorTransition
                id={id}
                type={type}
                autoComplete={id}
                aria-label={fieldLabel}
                {...field}
                aria-invalid={!!errors[id]}
                variant="floating"
                placeholder=" "
                data-testid={id}
              />
              <label htmlFor={id} className={floatingLabel}>
                {fieldLabel}
              </label>
            </>
          )}
        </div>
        {errors[id] && (
          <span role="alert" className="text-text-destructive mt-1 text-sm">
            {String(errors[id]?.message) ?? ''}
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      {errorMessage && (
        <ErrorMessage>
          {localize('com_auth_error_create')} {errorMessage}
        </ErrorMessage>
      )}
      {registerUser.isSuccess && countdown > 0 && (
        <div
          className="border-status-success-border bg-status-success-subtle text-text-secondary rounded-md border px-3 py-2 text-sm"
          role="alert"
        >
          {localize(
            startupConfig?.emailEnabled
              ? 'com_auth_registration_success_generic'
              : 'com_auth_registration_success_insecure',
          ) +
            ' ' +
            localize('com_auth_email_verification_redirecting', { 0: countdown.toString() })}
        </div>
      )}
      {!startupConfigError && !isFetching && (
        <>
          <form
            className="mt-6"
            aria-label="Registration form"
            method="POST"
            onSubmit={handleSubmit((data) => {
              const payload = {
                ...data,
                emailCode: requireEmailCode ? data.emailCode : undefined,
                token: token ?? undefined,
                ...(inviteCode.trim() ? { inviteCode: inviteCode.trim().toUpperCase() } : {}),
              } as TRegisterUser;
              registerUser.mutate(payload);
            })}
          >
            {renderInput('name', 'com_auth_full_name', 'text', {
              required: localize('com_auth_name_required'),
              minLength: {
                value: 3,
                message: localize('com_auth_name_min_length'),
              },
              maxLength: {
                value: 80,
                message: localize('com_auth_name_max_length'),
              },
            })}
            {renderInput('username', 'com_auth_username', 'text', {
              minLength: {
                value: 2,
                message: localize('com_auth_username_min_length'),
              },
              maxLength: {
                value: 80,
                message: localize('com_auth_username_max_length'),
              },
            })}
            {renderInput('email', 'com_auth_email', 'email', {
              required: localize('com_auth_email_required'),
              minLength: {
                value: 1,
                message: localize('com_auth_email_min_length'),
              },
              maxLength: {
                value: 120,
                message: localize('com_auth_email_max_length'),
              },
              pattern: {
                value: /\S+@\S+\.\S+/,
                message: localize('com_auth_email_pattern'),
              },
            })}
            {requireEmailCode && (
              <div className="mb-4">
                <div className="relative flex items-center gap-2">
                  <div className="relative grow">
                    <Input
                      colorTransition
                      id="emailCode"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      {...register('emailCode', {
                        required: requireEmailCode ? '请输入邮箱验证码' : false,
                        pattern: {
                          value: /^\d{6}$/,
                          message: '验证码为 6 位数字',
                        },
                      })}
                      aria-invalid={!!errors.emailCode}
                      variant="floating"
                      placeholder=" "
                      aria-label="邮箱验证码"
                      data-testid="emailCode"
                    />
                    <label htmlFor="emailCode" className={floatingLabel}>
                      邮箱验证码
                    </label>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={codeSending || codeCooldown > 0 || !watch('email')}
                    onClick={async () => {
                      const email = (watch('email') || '').trim();
                      if (!/\S+@\S+\.\S+/.test(email)) {
                        setErrorMessage('请先填写有效的邮箱地址');
                        return;
                      }
                      setCodeSending(true);
                      try {
                        const res = await fetch('/billing/auth/email-code', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ email }),
                        });
                        const data = await res.json().catch(() => ({}));
                        if (!res.ok) {
                          setErrorMessage(data.message || '验证码发送失败');
                          return;
                        }
                        setErrorMessage('');
                        setCodeCooldown(Math.ceil((data.cooldownMs || 60000) / 1000));
                      } catch {
                        setErrorMessage('验证码发送失败，请稍后重试');
                      } finally {
                        setCodeSending(false);
                      }
                    }}
                  >
                    {codeSending ? <Spinner className="size-4" /> : codeCooldown > 0 ? `${codeCooldown}s` : '获取验证码'}
                  </Button>
                </div>
                {errors.emailCode && <ErrorMessage>{errors.emailCode.message}</ErrorMessage>}
              </div>
            )}
            {renderInput('password', 'com_auth_password', 'password', {
              required: localize('com_auth_password_required'),
              minLength: {
                value: startupConfig?.minPasswordLength || 8,
                message: localize('com_auth_password_min_length'),
              },
              maxLength: {
                value: 128,
                message: localize('com_auth_password_max_length'),
              },
            })}
            {renderInput('confirm_password', 'com_auth_password_confirm', 'password', {
              validate: (value: string) =>
                value === password || localize('com_auth_password_not_match'),
            })}

            <div className="mb-4">
              <div className="relative">
                <Input
                  colorTransition
                  id="inviteCode"
                  type="text"
                  autoComplete="off"
                  required={requireInviteCode}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  variant="floating"
                  placeholder=" "
                  aria-label={requireInviteCode ? '邀请码（必填）' : '邀请码（选填）'}
                />
                <label htmlFor="inviteCode" className={floatingLabel}>
                  {requireInviteCode ? '邀请码（必填）' : '邀请码（选填，双方得奖励积分）'}
                </label>
              </div>
            </div>

            {startupConfig?.turnstile?.siteKey && (
              <div className="my-4 flex justify-center">
                <Turnstile
                  siteKey={startupConfig.turnstile.siteKey}
                  options={{
                    ...startupConfig.turnstile.options,
                    theme: validTheme,
                  }}
                  onSuccess={(token) => setTurnstileToken(token)}
                  onError={() => setTurnstileToken(null)}
                  onExpire={() => setTurnstileToken(null)}
                />
              </div>
            )}

            <div className="mt-6">
              <Button
                disabled={
                  Object.keys(errors).length > 0 ||
                  isSubmitting ||
                  (requireCaptcha && !turnstileToken)
                }
                type="submit"
                aria-label="Submit registration"
                variant="submit"
                shape="soft"
                size="auth"
                className="w-full"
              >
                {isSubmitting ? <Spinner /> : localize('com_auth_continue')}
              </Button>
            </div>

            {/* Under the button it is agreed to, and read before the account is
                created; the auth layout drops its footer bar in exchange. */}
            <LegalConsent startupConfig={startupConfig} />
          </form>

          <p className="text-text-secondary my-4 text-center text-sm font-light">
            {localize('com_auth_already_have_account')}{' '}
            <a
              href={loginPage()}
              aria-label="Login"
              className="text-accent-primary hover:text-accent-primary-hover inline-flex p-1 text-sm font-medium transition-colors"
            >
              {localize('com_auth_login')}
            </a>
          </p>
        </>
      )}
    </>
  );
};

export default Registration;
