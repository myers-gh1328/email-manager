<script lang="ts">
  import { applySignature } from '#lib/shared/signature.js';

  interface Preview {
    contact: { id: string; firstName: string; lastName: string; email: string };
    subject: string;
    body: string;
    missing: string[];
    skipped?: boolean;
    reason?: string;
  }

  let { previews, signature = '' }: { previews: Preview[]; signature?: string } = $props();

  let selectedId = $state('');
  let index = $derived(Math.max(previews.findIndex((preview) => preview.contact.id === selectedId), 0));
  let preview = $derived(previews[index]);
  let missingPreviews = $derived(previews.filter((item) => item.missing.length));
  let skippedPreviews = $derived(previews.filter((item) => item.skipped));

  function contactName(item: Preview) {
    return `${item.contact.firstName} ${item.contact.lastName}`.trim();
  }

  function show(nextIndex: number) {
    selectedId = previews[nextIndex]?.contact.id ?? '';
  }
</script>

{#snippet problem(label: string, items: Preview[])}
  <div class="problem">
    <strong>{label}</strong>
    {#each items as item (item.contact.id)}
      <button class="secondary" type="button" onclick={() => (selectedId = item.contact.id)}>{contactName(item)}</button>
    {/each}
  </div>
{/snippet}

{#if preview}
  <div class="email-preview">
    {#if missingPreviews.length}
      {@render problem(missingPreviews.length === 1 ? '1 email has missing details:' : `${missingPreviews.length} emails have missing details:`, missingPreviews)}
    {/if}
    {#if skippedPreviews.length}
      {@render problem(skippedPreviews.length === 1 ? '1 student will be skipped:' : `${skippedPreviews.length} students will be skipped:`, skippedPreviews)}
    {/if}

    {#if previews.length > 1}
      <div class="picker">
        <label>
          Previewing {index + 1} of {previews.length}
          <select value={preview.contact.id} onchange={(event) => (selectedId = event.currentTarget.value)}>
            {#each previews as item (item.contact.id)}
              <option value={item.contact.id}>{contactName(item)}</option>
            {/each}
          </select>
        </label>
        <button class="secondary" type="button" disabled={index === 0} onclick={() => show(index - 1)}>Previous</button>
        <button class="secondary" type="button" disabled={index === previews.length - 1} onclick={() => show(index + 1)}>Next</button>
      </div>
    {/if}

    <article class="message">
      <header>
        <p>To: {contactName(preview)} ({preview.contact.email})</p>
        <strong>{preview.subject}</strong>
      </header>
      {#if preview.missing.length}<p class="error">Missing template fields: {preview.missing.join(', ')}</p>{/if}
      {#if preview.skipped}<p class="error">Skipped because: {preview.reason}</p>{/if}
      <!-- The mail sender adds the signature, so it is only added here for display. -->
      <div class="message-body">{applySignature(preview.body, signature)}</div>
    </article>
  </div>
{:else}
  <p class="empty">No students to preview.</p>
{/if}

<style>
  .email-preview,
  .message {
    display: grid;
    gap: 12px;
    min-width: 0;
  }

  .problem {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    border-radius: 8px;
    background: var(--warn-bg);
    color: var(--warn-text);
    padding: 10px 12px;
  }

  .picker {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px;
  }

  .picker label {
    flex: 1 1 200px;
    min-width: 0;
  }

  @media (max-width: 560px) {
    .picker label {
      flex-basis: 100%;
    }
  }

  .message {
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    padding: 16px;
  }

  .message header {
    display: grid;
    gap: 4px;
    border-bottom: 1px solid var(--border-soft);
    padding-bottom: 12px;
  }

  .message header p {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.9rem;
  }

  .message header,
  .message-body {
    overflow-wrap: anywhere;
  }

  .message-body {
    max-width: 70ch;
    line-height: 1.5;
    white-space: pre-wrap;
  }
</style>
