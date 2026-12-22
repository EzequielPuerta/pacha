<script lang="ts">
	let { data, form } = $props();
</script>

<h1>Notes</h1>

<form method="POST" action="?/create" class="card">
	<p><input name="title" placeholder="Title" /></p>
	<p><textarea name="body" placeholder="Text"></textarea></p>
	{#if form?.message}<p style="color: #b00020">{form.message}</p>{/if}
	<button>Save</button>
</form>

{#each data.notes as note (note.id)}
	<form method="POST" action="?/remove" class="card">
		<input type="hidden" name="id" value={note.id} />
		<strong>{note.title}</strong>
		<button style="float: right">Delete</button>
	</form>
{/each}
