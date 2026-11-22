// 多语言图片类名（@ruleo/vite-config 的 i18nImages 生成）：bg-i18n-<名字> 写错时 no-unknown-classes 报错

export function I18nImage() {
  return (
    <div className="flex gap-2">
      <div className="bg-i18n-banner md:bg-i18n-banner h-20 bg-contain">合法：生成过的图片名</div>
      <div
        // expect: better-tailwindcss/no-unknown-classes
        className="bg-i18n-baner h-20"
      >
        图片名写错
      </div>
      <div className="bg-i18n h-20">合法：不是 bg-i18n- 开头，不检查</div>
    </div>
  )
}
