# @ruleo/vite-config

## 0.1.0-beta.1

### Patch Changes

- fc05e5c: 修复 `@ruleo/vite-config/jsdom-form-data` 在 Node 22 上的两个问题：上传的 `FormData` 带着空文件时，`request.formData()` 不再一直卡住；读出来的文件是 jsdom 的 `File`，`instanceof File` 和 `FileReader` 都能用

## 0.1.0-beta.0

### Minor Changes

- 首次公开发布。还在 0.x 阶段，写法随时可能变
