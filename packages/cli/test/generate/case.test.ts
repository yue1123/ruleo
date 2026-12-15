/** 模板变量的大小写变换：期望值手写。重点是数字留在它所在的词里，已经是 kebab-case 的名字经过 .kebab 不变 */

import { it, expect, describe } from 'vitest'

import { TRANSFORMS } from '../../src/plugins/generate/case.ts'

describe('大小写变换', () => {
  it.each([
    // 原文、pascal、camel、kebab、constant
    ['user-profile', 'UserProfile', 'userProfile', 'user-profile', 'USER_PROFILE'],
    ['UserCard', 'UserCard', 'userCard', 'user-card', 'USER_CARD'],
    ['userCard', 'UserCard', 'userCard', 'user-card', 'USER_CARD'],
    ['HTTPRequest', 'HttpRequest', 'httpRequest', 'http-request', 'HTTP_REQUEST'],
    ['users/[id]', 'UsersId', 'usersId', 'users-id', 'USERS_ID'],
    ['[[...slug]]', 'Slug', 'slug', 'slug', 'SLUG'],
    ['i18n', 'I18n', 'i18n', 'i18n', 'I18N'],
    ['I18NProvider', 'I18nProvider', 'i18nProvider', 'i18n-provider', 'I18N_PROVIDER'],
    ['web3', 'Web3', 'web3', 'web3', 'WEB3'],
    ['oauth2-callback', 'Oauth2Callback', 'oauth2Callback', 'oauth2-callback', 'OAUTH2_CALLBACK'],
    ['oauth2API', 'Oauth2Api', 'oauth2Api', 'oauth2-api', 'OAUTH2_API'],
    ['user2Card', 'User2Card', 'user2Card', 'user2-card', 'USER2_CARD'],
    ['step-2', 'Step2', 'step2', 'step-2', 'STEP_2'],
    ['404', '404', '404', '404', '404'],
    ['用户-列表', '用户列表', '用户列表', '用户-列表', '用户_列表'],
    ['', '', '', '', ''],
  ])('%s', (text, ...expected) => {
    const results = ['pascal', 'camel', 'kebab', 'constant'].map((name) =>
      TRANSFORMS.get(name)?.(text),
    )
    expect(results).toEqual(expected)
  })
})
