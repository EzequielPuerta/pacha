import { definePlugin } from 'pacha';

/** No permission, no data: it only adds a menu entry, to show how entries add up. */
export const inspector = definePlugin({
	name: 'inspector',
	adminNav: [{ label: 'Plugins', href: '/admin/plugins', order: 90 }]
});
