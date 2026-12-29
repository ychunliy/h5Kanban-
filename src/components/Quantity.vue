<template>
  <div class="step">
    <button
      :disabled="value <= 1"
      @click="value--"
      aria-label="−"
    >
      <Minus :size="14" /></button
    ><input
      type="number"
      inputmode="numeric"
      min="1"
      max="99999"
      :aria-label="shop.qty"
      :value="value"
      @change="change"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
    /><button
      :disabled="value >= 99999"
      @click="value++"
      aria-label="+"
    >
      <Plus :size="14" />
    </button>
  </div>
</template>
<script setup lang="ts">
import { Minus, Plus } from 'lucide-vue-next';
import { shop } from '../shop';
const value = defineModel<number>({ required: true });
function change(event: Event) {
  const el = event.target as HTMLInputElement;
  value.value = Math.max(1, Math.min(99999, Math.floor(el.valueAsNumber || 1)));
  el.value = String(value.value);
}
</script>
<style scoped>
.step {
  display: flex;
  align-items: center;
  border-radius: 8px;
  border: 1px solid #ddd;
  width: max-content;
}
.step button {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
}
input {
  width: 54px;
  text-align: center;
  appearance: textfield;
  border: none;
  font-size: 16px;
}
input::-webkit-inner-spin-button {
  appearance: none;
}
</style>
