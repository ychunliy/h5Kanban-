<template>
  <div class="category-tags">
    <div
      v-if="tags.length"
      class="selected-tags"
    >
      <button
        v-for="tag in tags"
        :key="tag"
        type="button"
        :aria-label="$t('移除 {p0}', {p0: tag})"
        @click="tags = tags.filter((value) => value !== tag)"
      >
        {{ tag }} ×
      </button>
    </div>
    <div class="tag-input">
      <input
        :id="id"
        v-model="input"
        :list="`${id}-options`"
        :placeholder="allowCreate ? $t('查找或输入选项') : $t('选择预设选项')"
        maxlength="100"
        @keydown.enter.prevent="add"
      />
      <button
        type="button"
        :disabled="
          !input.trim() || tags.length >= 50 || (!allowCreate && !options.includes(input.trim()))
        "
        @click="add"
      >
        {{ $t("添加") }}
      </button>
    </div>
    <datalist :id="`${id}-options`">
      <option
        v-for="option in props.options.filter((value) => !tags.includes(value))"
        :key="option"
        :value="option"
      />
    </datalist>
  </div>
</template>

<script setup lang="ts">


import { ref } from 'vue';

const props = withDefaults(
  defineProps<{ id: string; options: string[]; allowCreate?: boolean }>(),
  { allowCreate: true },
);
const tags = defineModel<string[]>({ required: true });
const input = ref('');
function add() {
  const value = input.value.trim();
  if (
    value &&
    (props.allowCreate || props.options.includes(value)) &&
    tags.value.length < 50 &&
    !tags.value.some((tag) => tag.toLowerCase() === value.toLowerCase())
  ) {
    tags.value = [...tags.value, value];
  }
  input.value = '';
}
</script>

<style scoped>
.category-tags {
  margin-top: 8px;
}
.selected-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 6px;
}
.selected-tags button {
  background: #edf1e6;
  border-radius: 3px;
  padding: 3px 6px;
  overflow-wrap: anywhere;
}
.tag-input {
  display: flex;
  gap: 4px;
}
.tag-input input {
  flex: 1;
  min-width: 0;
  padding: 9px;
  border: 1px solid #dfe6d6;
}
.tag-input button {
  padding: 5px;
  background: #edf1e6;
  white-space: nowrap;
}
</style>
