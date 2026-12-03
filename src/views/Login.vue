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
      <h1>{{ t(registering ? 'auth.register' : 'auth.login') }}</h1>
      <label
        >{{ t('auth.username') }}
        <input
          v-model="username"
          autocomplete="username"
          :placeholder="t('auth.usernamePlaceholder')"
          required
          :minlength="registering ? 3 : undefined"
          maxlength="80"
          :pattern="registering ? '[a-zA-Z0-9_.@\\-]+' : undefined"
          :disabled="busy"
        />
      </label>
      <label
        >{{ t('auth.password') }}
        <div class="auth-password">
          <input
            v-model="password"
            :type="visible ? 'text' : 'password'"
            :autocomplete="registering ? 'new-password' : 'current-password'"
            :placeholder="t(registering ? 'auth.passwordMinimum' : 'auth.passwordPlaceholder')"
            required
            :minlength="registering ? 6 : undefined"
            maxlength="128"
            :disabled="busy"
          />
          <button
            type="button"
            :aria-label="t(visible ? 'auth.hidePassword' : 'auth.showPassword')"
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
      <p
        v-if="error"
        class="auth-error"
        role="alert"
      >
        {{ localizeError(error) }}
      </p>
      <button
        class="auth-submit"
        :disabled="busy"
      >
        {{
          t(
            busy
              ? registering
                ? 'auth.registering'
                : 'auth.signingIn'
              : registering
                ? 'auth.register'
                : 'auth.login',
          )
        }}
      </button>
      <p class="auth-switch">
        {{ t(registering ? 'auth.haveAccount' : 'auth.noAccount')
        }}<RouterLink
          v-if="!busy"
          :to="alternateRoute"
          >{{ t(registering ? 'auth.goLogin' : 'auth.register') }}</RouterLink
        >
      </p>
    </form>
  </main>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Eye, EyeOff } from 'lucide-vue-next';
import { api } from '../api';
import { useI18n } from 'vue-i18n';
import { localizeError } from '../i18n';
const { t } = useI18n();
const route = useRoute(),
  router = useRouter();
const registering = computed(() => route.path === '/register');
const username = ref(''),
  password = ref('');
const visible = ref(false),
  busy = ref(false),
  error = ref<unknown>('');
const alternateRoute = computed(() => ({
  path: registering.value ? '/login' : '/register',
  query: route.query.redirect ? { redirect: String(route.query.redirect) } : {},
}));
watch(registering, () => {
  password.value = '';
  visible.value = false;
  error.value = '';
});
async function submit() {
  error.value = '';
  busy.value = true;
  try {
    await api(registering.value ? '/api/viewer/register' : '/api/viewer/login', {
      method: 'POST',
      body: JSON.stringify({ username: username.value, password: password.value }),
    });
    password.value = '';
    const target = String(route.query.redirect || '/');
    await router.replace(
      target.startsWith('/') &&
        !target.startsWith('//') &&
        !target.includes('\\') &&
        !/^\/(login|register)(?:[/?#]|$)/.test(target)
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
  left: 40px;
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
