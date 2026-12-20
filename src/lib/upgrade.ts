import type { PlanKey } from '../types/domain'
import { getPlan } from './plans'

export const UPGRADE_CONTACT = {
  whatsappNumber: '213000000000',
  email: 'lexflex.store@gmail.com',
}

export function buildUpgradeMessage(args: {
  storeName: string
  storeSlug: string
  currentPlan: PlanKey
  requestedPlan?: PlanKey
}) {
  const current = getPlan(args.currentPlan).name
  const requested = args.requestedPlan ? getPlan(args.requestedPlan).name : 'a higher plan'
  return `Hello Flex Store, I want to upgrade my store.\n\nStore: ${args.storeName}\nSlug: ${args.storeSlug}\nCurrent plan: ${current}\nRequested plan: ${requested}\n\nPlease share payment instructions (CCP/Baridimob/bank transfer).`
}

export function whatsappUpgradeUrl(message: string): string {
  return `https://wa.me/${UPGRADE_CONTACT.whatsappNumber}?text=${encodeURIComponent(message)}`
}

export function mailtoUpgradeUrl(message: string): string {
  const subject = encodeURIComponent('Flex Store plan upgrade request')
  return `mailto:${UPGRADE_CONTACT.email}?subject=${subject}&body=${encodeURIComponent(message)}`
}
