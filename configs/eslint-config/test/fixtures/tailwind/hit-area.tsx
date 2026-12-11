// Tailwind 类名检查：热区（@ruleo/tailwind-utilities）和 better-tailwindcss 查错规则的样例。
// no-unknown-classes 只检查热区类名 hit-*，其余类名不管

export function HitArea({ active, size }: { active: boolean; size: number }) {
  return (
    <div className="card flex gap-2">
      <button className="hit-x-2 hit-y-1.5" type="button">
        合法：热区的两个方向组合
      </button>
      <button className="hit-[10px] debug-hit md:hit-3" type="button">
        合法：variant、任意值、调试类
      </button>
      <button className="hit-2 before:content-['*']" type="button">
        合法：热区只占用 ::after，before: 可以用
      </button>
      <button
        // expect: better-tailwindcss/no-unknown-classes
        className="hit-x-1.3"
        type="button"
      >
        数值不是 0.25 的倍数
      </button>
      <button className="text-gray-450 card-box" type="button">
        合法：不是热区的类名不检查（no-unknown-classes 只查 hit-*）
      </button>
      <button
        // expect: ruleo/no-hit-area-after
        className="hit-x-2 after:content-['x']"
        type="button"
      >
        热区和 after: 抢同一个伪元素
      </button>
      <button
        // expect: ruleo/no-hit-area-after
        className={clsx('md:hit-y-2', active && 'md:after:bg-red-500')}
        type="button"
      >
        cn / clsx 的参数也算同一个元素
      </button>
      <button
        // expect: ruleo/no-hit-area-after
        className="hit-2 [&::after]:block"
        type="button"
      >
        任意 variant 写的 ::after
      </button>
      <button
        // expect: better-tailwindcss/no-concatenated-classes
        className={`hit-x-${size}`}
        type="button"
      >
        拼接的类名 Tailwind 扫描不到
      </button>
      <button
        // expect: better-tailwindcss/no-duplicate-classes
        className="flex flex"
        type="button"
      >
        重复的类名
      </button>
      <button
        // expect: better-tailwindcss/no-deprecated-classes, better-tailwindcss/enforce-canonical-classes
        className="flex-shrink-0"
        type="button"
      >
        v3 改名的类：两条规则都报，自动修复结果都是 shrink-0
      </button>
      <button
        // expect: better-tailwindcss/no-deprecated-classes
        className="bg-opacity-50"
        type="button"
      >
        v3 删除的类：在 v4 里什么都不生成
      </button>
      <button
        // expect: better-tailwindcss/enforce-canonical-classes, better-tailwindcss/enforce-canonical-classes
        className="h-4 w-4"
        type="button"
      >
        可以合并成 size-4（两个类各报一次）
      </button>
      <button
        // expect: better-tailwindcss/enforce-canonical-classes
        className="!hit-2"
        type="button"
      >
        v4 的 important 写在末尾：hit-2!
      </button>
      <button
        // expect: better-tailwindcss/no-unnecessary-whitespace
        className="flex  gap-2"
        type="button"
      >
        类名之间多余的空格
      </button>
      <button className="hit-count after:content-['x']" type="button">
        合法：项目自己以 hit- 开头的类名不是热区
      </button>
      <button className={clsx('hit-2', String(size) === 'after:wide' && 'p-2')} type="button">
        合法：比较里的字符串不是类名
      </button>
    </div>
  )
}

/** 样例用的 clsx：better-tailwindcss 按函数名识别它的参数 */
function clsx(...values: (false | string | undefined)[]): string {
  return values.filter(Boolean).join(' ')
}
