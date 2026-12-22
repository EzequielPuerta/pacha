<script lang="ts">
	let { children } = $props();
</script>

<main>{@render children()}</main>

<style>
	:global(body) {
		font-family: system-ui, sans-serif;
		margin: 0;
		background: #f6f5f1;
		color: #222;
	}
	main {
		max-width: 44rem;
		margin: 0 auto;
		padding: 2rem 1rem;
	}
	:global(a) {
		color: #8a5a00;
	}
	:global(input),
	:global(textarea),
	:global(select) {
		font: inherit;
		padding: 0.4rem;
		width: 100%;
		box-sizing: border-box;
	}
	:global(button) {
		font: inherit;
		padding: 0.4rem 0.9rem;
		cursor: pointer;
	}
	:global(.card) {
		background: #fff;
		border: 1px solid #ddd;
		border-radius: 6px;
		padding: 0.8rem 1rem;
		margin: 0.6rem 0;
	}
</style>
