<script lang="ts">
	let { data } = $props();
</script>

<h1>Notes</h1>
<p>
	{#if data.user}
		Signed in as <strong>{data.user}</strong>. <a href="/admin">Admin</a> ·
		<a href="/logout">Sign out</a>
	{:else}
		<a href="/login">Sign in</a> to write notes.
	{/if}
	· <a href="/api/notes">/api/notes</a>
</p>

{#each data.notes as note (note.id)}
	<article class="card">
		<h3>{note.title}</h3>
		<p>{note.body}</p>
		<small>{new Date(note.createdAt).toLocaleString('en-US')}</small>
	</article>
{:else}
	<p>No notes yet.</p>
{/each}
