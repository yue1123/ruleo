---
'@ruleo/vite-config': patch
---

修复 `@ruleo/vite-config/jsdom-form-data` 在 Node 22 上的两个问题：上传的 `FormData` 带着空文件时，`request.formData()` 不再一直卡住；读出来的文件是 jsdom 的 `File`，`instanceof File` 和 `FileReader` 都能用
