import { createRouter, createWebHistory } from 'vue-router'

import DeliveryDetail from '@/views/DeliveryDetail.vue'
import Overview from '@/views/Overview.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/delivery/:vesselKey', name: 'delivery-detail', component: DeliveryDetail, props: true },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
