import { createBrowserRouter } from 'react-router'

import { UserListPage } from '@/pages/UserListPage'

export const router = createBrowserRouter([{ path: '/', element: <UserListPage /> }])
