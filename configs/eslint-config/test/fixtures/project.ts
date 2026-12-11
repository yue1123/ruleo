// expect: no-restricted-syntax
export const enum Color {
  Red,
}

// expect: no-restricted-syntax
export default function main(): Color {
  return Color.Red
}
