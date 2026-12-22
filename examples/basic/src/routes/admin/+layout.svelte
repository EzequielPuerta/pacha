<script lang="ts">
	let { data, children } = $props();
</script>

<nav>
	<a href="/">← Site</a>
	{#each data.nav as item (item.href)}
		· <a href={item.href}>{item.label}</a>
	{/each}
	· <span>({data.user})</span>
</nav>

{@render children()}
