<script lang="ts">
	let { data } = $props();
</script>

<h1>Installed plugins</h1>
{#each data.plugins as plugin (plugin.name)}
	<div class="card">
		<strong>{plugin.name}</strong>
		{#if plugin.requires.length}<small> requires {plugin.requires.join(', ')}</small>{/if}
		{#if plugin.hasHook}<small> · has a hook</small>{/if}
	</div>
{/each}

<h2>Declared permissions</h2>
{#each data.permissions as permission (permission.key)}
	<div class="card"><code>{permission.key}</code>: {permission.label}</div>
{/each}
