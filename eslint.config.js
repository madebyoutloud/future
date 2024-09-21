// @ts-check
import { createConfig } from '@outloud/eslint-config-typescript'

export default createConfig()
  .append({
    rules: {
      '@stylistic/newline-per-chained-call': [
        'error', {
          ignoreChainWithDepth: 2,
        },
      ],
    },
  })
