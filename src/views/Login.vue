<template>
  <main class="auth-page">
    <img
      class="auth-brand"
      src="/brand/grxplore-logo.png"
      alt="GRXPLORE"
      width="300"
      height="66"
    />
    <form
      class="auth-form"
      @submit.prevent="submit"
    >
      <h1>
        {{
          $t(
            binding
              ? 'auth.bindEmail'
              : recovering
                ? 'auth.resetPassword'
                : registering
                  ? 'auth.register'
                  : 'auth.login',
          )
        }}
      </h1>
      <p
        v-if="binding || recovering"
        class="auth-hint"
      >
        {{ $t(binding ? 'auth.bindHint' : 'auth.resetHint') }}
      </p>
      <label v-if="!binding"
        >{{ $t(registering || recovering ? 'auth.username' : 'auth.loginIdentity') }}
        <input
          v-model="username"
          autocomplete="username"
          :placeholder="
            $t(
              registering || recovering
                ? 'auth.usernamePlaceholder'
                : 'auth.loginIdentityPlaceholder',
            )
          "
          required
          :minlength="registering ? 3 : undefined"
          :maxlength="registering || recovering ? 80 : 254"
          :pattern="registering ? '[a-zA-Z0-9_.@\\-]+' : undefined"
          :disabled="busy"
        />
      </label>
      <label v-if="registering || recovering || binding">
        {{ $t('auth.email') }}
        <input
          ref="emailInput"
          v-model="email"
          type="email"
          autocomplete="email"
          :placeholder="$t('auth.emailPlaceholder')"
          required
          maxlength="254"
          :disabled="busy"
        />
      </label>
      <label
        >{{
          $t(recovering ? 'auth.newPassword' : binding ? 'auth.currentPassword' : 'auth.password')
        }}
        <div class="auth-password">
          <input
            v-model="password"
            :type="visible ? 'text' : 'password'"
            :autocomplete="registering || recovering ? 'new-password' : 'current-password'"
            :placeholder="
              $t(registering || recovering ? 'auth.passwordMinimum' : 'auth.passwordPlaceholder')
            "
            required
            :minlength="registering || recovering ? 6 : undefined"
            maxlength="128"
            :disabled="busy"
          />
          <button
            type="button"
            :aria-label="$t(visible ? 'auth.hidePassword' : 'auth.showPassword')"
            :aria-pressed="visible"
            @click="visible = !visible"
          >
            <EyeOff
              v-if="visible"
              :size="18"
            /><Eye
              v-else
              :size="18"
            />
          </button>
        </div>
      </label>
      <label
        v-if="registering || recovering || binding"
        class="auth-code-label"
      >
        {{ $t('auth.emailCode') }}
        <div class="auth-code">
          <input
            v-model="code"
            :aria-label="$t('auth.emailCode')"
            inputmode="numeric"
            autocomplete="one-time-code"
            pattern="[0-9]{6}"
            maxlength="6"
            required
            :placeholder="$t('auth.codePlaceholder')"
            :disabled="busy"
          />
          <button
            type="button"
            :disabled="busy || sending || cooldown > 0"
            @click="sendCode"
          >
            {{
              $t(
                sending
                  ? 'auth.sendingCode'
                  : cooldown > 0
                    ? 'auth.resendCountdown'
                    : 'auth.sendCode',
                { seconds: cooldown },
              )
            }}
          </button>
        </div>
      </label>
      <p
        v-if="notice"
        class="auth-notice"
        role="status"
      >
        {{ notice }}
      </p>
      <p
        v-if="error"
        class="auth-error"
        role="alert"
      >
        {{ localizeError(error) }}
      </p>
      <RouterLink
        v-if="!registering && !recovering && !binding && !busy"
        class="auth-forgot"
        :to="authRoute('/forgot-password')"
        >{{ $t('auth.forgotPassword') }}</RouterLink
      >
      <button
        class="auth-submit"
        :disabled="busy || sending"
      >
        {{
          $t(
            binding
              ? busy
                ? 'auth.binding'
                : 'auth.bindEmail'
              : recovering
                ? busy
                  ? 'auth.resetting'
                  : 'auth.resetPassword'
                : busy
                  ? registering
                    ? 'auth.registering'
                    : 'auth.signingIn'
                  : registering
                    ? 'auth.register'
                    : 'auth.login',
          )
        }}
      </button>
      <p
        v-if="!recovering && !binding"
        class="auth-switch"
      >
        {{ $t(registering ? 'auth.haveAccount' : 'auth.noAccount')
        }}<RouterLink
          v-if="!busy"
          :to="alternateRoute"
          >{{ $t(registering ? 'auth.goLogin' : 'auth.register') }}</RouterLink
        >
      </p>
      <p
        v-else
        class="auth-switch"
      >
        <RouterLink
          v-if="!busy"
          :to="binding ? '/' : authRoute('/login')"
          >{{ $t(binding ? 'auth.backToLibrary' : 'auth.goLogin') }}</RouterLink
        >
      </p>
    </form>
  </main>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Eye, EyeOff } from 'lucide-vue-next';
import { api } from '../api';
import { useI18n } from 'vue-i18n';
import { localizeError } from '../i18n';
const { t } = useI18n();
const route = useRoute(),
  router = useRouter();
const registering = computed(() => route.path === '/register');
const recovering = computed(() => route.path === '/forgot-password');
const binding = computed(() => route.path === '/bind-email');
const username = ref(''),
  password = ref('');
const email = ref(''),
  code = ref(''),
  challengeId = ref(''),
  sending = ref(false),
  cooldown = ref(0),
  notice = ref(''),
  emailInput = ref<HTMLInputElement>();
let cooldownTimer: ReturnType<typeof setInterval> | undefined;
let requestVersion = 0;
onUnmounted(() => {
  requestVersion++;
  clearInterval(cooldownTimer);
});
const authRoute = (path: string) => ({
  path,
  query: route.query.redirect ? { redirect: String(route.query.redirect) } : {},
});
const visible = ref(false),
  busy = ref(false),
  error = ref<unknown>('');
const alternateRoute = computed(() => ({
  path: registering.value ? '/login' : '/register',
  query: route.query.redirect ? { redirect: String(route.query.redirect) } : {},
}));
watch(
  () => route.path,
  () => {
    requestVersion++;
    sending.value = false;
    password.value = '';
    code.value = '';
    challengeId.value = '';
    notice.value = '';
    cooldown.value = 0;
    clearInterval(cooldownTimer);
    visible.value = false;
    error.value = '';
  },
);
watch(email, () => {
  challengeId.value = '';
  code.value = '';
  notice.value = '';
});
watch(username, () => {
  if (recovering.value) {
    challengeId.value = '';
    code.value = '';
    notice.value = '';
  }
});
async function sendCode() {
  if (!emailInput.value?.reportValidity()) return;
  error.value = '';
  if (!binding.value && !username.value.trim()) {
    error.value = t('auth.usernamePlaceholder');
    return;
  }
  if (binding.value && !password.value) {
    error.value = t('auth.passwordPlaceholder');
    return;
  }
  sending.value = true;
  const version = ++requestVersion;
  const sentEmail = email.value,
    sentUsername = username.value;
  try {
    const endpoint = binding.value
      ? '/api/viewer/email/code'
      : recovering.value
        ? '/api/viewer/password/code'
        : '/api/viewer/register/code';
    const result = await api<{ challengeId: string; retryAfter: number }>(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        username: sentUsername,
        email: sentEmail,
        ...(binding.value ? { password: password.value } : {}),
      }),
    });
    if (version !== requestVersion || sentEmail !== email.value || sentUsername !== username.value)
      return;
    challengeId.value = result.challengeId;
    cooldown.value = result.retryAfter;
    clearInterval(cooldownTimer);
    cooldownTimer = setInterval(() => {
      if (--cooldown.value <= 0) clearInterval(cooldownTimer);
    }, 1000);
    notice.value = t(recovering.value ? 'auth.resetCodeSent' : 'auth.codeSent');
  } catch (e) {
    if (version === requestVersion) error.value = e;
  } finally {
    if (version === requestVersion) sending.value = false;
  }
}
async function submit() {
  error.value = '';
  notice.value = '';
  if ((registering.value || recovering.value || binding.value) && !challengeId.value) {
    error.value = t('auth.requestCodeFirst');
    return;
  }
  busy.value = true;
  try {
    const endpoint = binding.value
      ? '/api/viewer/email/bind'
      : recovering.value
        ? '/api/viewer/password/reset'
        : registering.value
          ? '/api/viewer/register'
          : '/api/viewer/login';
    await api(endpoint, {
      method: 'POST',
      body: JSON.stringify({
        username: username.value,
        password: password.value,
        email: email.value,
        code: code.value,
        challengeId: challengeId.value,
      }),
    });
    password.value = '';
    if (binding.value) {
      await router.replace('/');
      return;
    }
    if (recovering.value) {
      await router.replace(authRoute('/login'));
      notice.value = t('auth.passwordReset');
      return;
    }
    const target = String(route.query.redirect || '/');
    await router.replace(
      target.startsWith('/') &&
        !target.startsWith('//') &&
        !target.includes('\\') &&
        !/^\/(login|register|forgot-password|bind-email)(?:[/?#]|$)/.test(target)
        ? target
        : '/',
    );
  } catch (e) {
    error.value = e;
  } finally {
    busy.value = false;
  }
}
</script>

<style scoped>
.auth-page {
  position: relative;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: 150px 20px;
  background: #fff;
  color: #222;
}
.auth-brand {
  position: absolute;
  top: 40px;
  left: 50%;
  transform: translateX(-50%);
  width: 300px;
  height: 66px;
  object-fit: contain;
}
.auth-form {
  width: 100%;
  max-width: 340px;
  display: flex;
  flex-direction: column;
  gap: 23px;
}
.auth-form h1 {
  font-size: 25px;
  font-weight: 600;
  margin: 0 0 9px;
  letter-spacing: 0;
}
.auth-form label {
  font-size: 14px;
  line-height: 1.5;
  color: #444;
}
.auth-form label > input,
.auth-password {
  margin-top: 9px;
  border: 1px solid #dcdcdc;
  border-radius: 5px;
  background: #fff;
}
.auth-form label > input,
.auth-password input {
  width: 100%;
  min-width: 0;
  font-size: 16px;
  color: #222;
  padding: 12px;
  line-height: 1.5;
}
.auth-form input:focus {
  outline: 2px solid #777;
  outline-offset: 1px;
}
.auth-form input::placeholder {
  color: #aaa;
  font-size: 14px;
}
.auth-password {
  display: flex;
  align-items: center;
}
.auth-password input {
  border: 0;
  background: transparent;
  outline: none !important;
  border-radius: 5px;
}
.auth-password:focus-within {
  outline: 2px solid #777;
  outline-offset: 1px;
}
.auth-password button {
  display: grid;
  place-items: center;
  width: 44px;
  min-height: 44px;
  flex-shrink: 0;
  color: #888;
}
.auth-submit {
  background: #222;
  color: #fff;
  min-height: 46px;
  border-radius: 5px;
  font-size: 15px;
  margin-top: 3px;
}
.auth-submit:hover {
  background: #444;
}
.auth-switch {
  font-size: 13px;
  line-height: 1.8;
  text-align: center;
  color: #888;
}
.auth-switch a {
  color: #333;
  font-weight: 400;
  margin-left: 7px;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.auth-error {
  font-size: 13px;
  color: #b33;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
.auth-hint,
.auth-notice {
  font-size: 13px;
  line-height: 1.7;
}
.auth-hint {
  color: #777;
  margin-top: -12px;
}
.auth-notice {
  color: #28734b;
}
.auth-code {
  display: flex;
  gap: 8px;
  margin-top: 9px;
}
.auth-code input {
  width: 0;
  flex: 1;
  min-width: 0;
  border: 1px solid #dcdcdc;
  border-radius: 5px;
  padding: 12px;
  font-size: 16px;
}
.auth-code button {
  flex-shrink: 0;
  border: 1px solid #dcdcdc;
  border-radius: 5px;
  padding: 8px 12px;
  font-size: 13px;
  color: #444;
}
.auth-forgot {
  color: #666;
  font-size: 13px;
  text-align: right;
  margin-top: -12px;
  text-decoration: underline;
  text-underline-offset: 3px;
}
@media (max-width: 767px) {
  .auth-page {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 32px;
    padding: 65px 26px 40px;
  }
  .auth-brand {
    position: static;
    transform: none;
    margin-inline: auto;
    width: min(270px, 100%);
    height: 140px;
    flex-shrink: 0;
  }
  .auth-form {
    max-width: 340px;
    gap: 22px;
  }
  .auth-form h1 {
    font-size: 27px;
  }
  .auth-form label {
    font-size: 16px;
  }
  .auth-form label > input,
  .auth-password input {
    font-size: 18px;
  }
  .auth-form input::placeholder {
    font-size: 16px;
  }
  .auth-submit {
    font-size: 17px;
  }
  .auth-switch,
  .auth-error {
    font-size: 15px;
  }
}
</style>
