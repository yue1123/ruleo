import { dirname, join } from 'node:path'
import { ref } from 'vue'

export const file = ref(join(dirname('/a'), 'b'))
