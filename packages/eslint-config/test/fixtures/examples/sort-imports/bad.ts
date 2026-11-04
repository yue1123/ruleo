import { ref } from 'vue'
// expect: perfectionist/sort-imports, perfectionist/sort-named-imports
import { join, dirname } from 'node:path'

export const file = ref(join(dirname('/a'), 'b'))
