import { ref } from 'vue'
import { join, dirname } from 'node:path'

export const file = ref(join(dirname('/a'), 'b'))
