// expect: perfectionist/sort-named-imports
import { dirname, join } from 'node:path'
// expect: perfectionist/sort-imports
import { ref } from 'vue'

export const file = ref(join(dirname('/a'), 'b'))
