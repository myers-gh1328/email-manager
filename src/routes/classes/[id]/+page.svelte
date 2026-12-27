<script lang="ts">
  import { SvelteURLSearchParams } from 'svelte/reactivity';
	  import { enhance } from '$app/forms';
	  import BusyOverlay from '#lib/BusyOverlay.svelte';
	  import ContactMultiSelect from '#lib/ContactMultiSelect.svelte';
	  import SearchSelect from '#lib/SearchSelect.svelte';
	  import { formatClassSchedule, formatDateTime, purposeLabel, scheduledEmailSendSummary, scheduledEmailStatusLabel, timingLabel } from '#lib/shared/format.js';

  let { data, form } = $props();
  let importingImage = $state(false);
  let loadedSessionId = $state('');
  let editStartsOn = $state('');
  let editEndsOn = $state('');
  let editEndDateTouched = $state(false);
  let courseOptions = $derived(data.courseTypes.map((course) => ({ value: course.id, label: course.name })));
  let locationOptions = $derived(data.locations.map((location) => ({ value: location.id, label: location.name })));
  let templateOptions = $derived([
    ...data.defaultTemplates.map((item) => ({ value: `default:${item.purpose}:${item.templateId}`, label: `${purposeLabel(item.purpose)} · ${item.templateName} · ${timingLabel(item.sendOffsetMinutes)}` })),
    ...data.templateOptions
  ]);
  let aiImageImportReady = $derived(Boolean(data.settings.aiEnabled && data.settings.aiVisionEnabled && data.settings.aiEndpointConfigured));
  let rosterSearch = $derived(data.rosterPage.search ?? '');
  let currentRosterPage = $derived(Math.floor(data.rosterPage.offset / data.rosterPage.limit) + 1);
  let totalRosterPages = $derived(Math.max(Math.ceil(data.rosterPage.total / data.rosterPage.limit), 1));
  let classEmailSearch = $derived(data.scheduledCampaignsPage.search ?? '');
  let currentClassEmailsPage = $derived(Math.floor(data.scheduledCampaignsPage.offset / data.scheduledCampaignsPage.limit) + 1);
  let totalClassEmailsPages = $derived(Math.max(Math.ceil(data.scheduledCampaignsPage.total / data.scheduledCampaignsPage.limit), 1));
  let classDetailReturnTo = $derived(classEmailsPageHref(currentClassEmailsPage));
  let appDataAddHref = $derived(`/settings?section=app-data&returnTo=${encodeURIComponent(classDetailReturnTo)}`);
  let addContactHref = $derived(`/contacts?action=add&returnTo=${encodeURIComponent(classDetailReturnTo)}`);
  let addTemplateHref = $derived(`/templates?action=create&returnTo=${encodeURIComponent(classDetailReturnTo)}`);

  $effect(() => {
    if (loadedSessionId !== data.session.id) {
      loadedSessionId = data.session.id;
      editStartsOn = data.session.startsOn;
      editEndsOn = data.session.endsOn || data.session.startsOn;
      editEndDateTouched = false;
    }
    if (!editEndDateTouched) editEndsOn = editStartsOn;
  });

	  function showImageImportBusy() {
    importingImage = true;
    return async ({ update }: { update: () => Promise<void> }) => {
      try {
        await update();
      } finally {
        importingImage = false;
      }
    };
  }

  function checklistForContact(contactId: string) {
    return data.checklistState.filter((item) => item.contactId === contactId);
  }

  function rosterPageHref(page: number) {
    const params = new SvelteURLSearchParams();
    if (data.returnTo) params.set('returnTo', data.returnTo);
    if (data.rosterPage.search) params.set('search', data.rosterPage.search);
    if (page > 1) params.set('page', String(page));
    if (data.scheduledCampaignsPage.search) params.set('emailSearch', data.scheduledCampaignsPage.search);
    if (currentClassEmailsPage > 1) params.set('emailPage', String(currentClassEmailsPage));
    const query = params.toString();
    return query ? `/classes/${data.session.id}?${query}` : `/classes/${data.session.id}`;
  }

  function classEmailsPageHref(page: number) {
    const params = new SvelteURLSearchParams();
    if (data.returnTo) params.set('returnTo', data.returnTo);
    if (data.rosterPage.search) params.set('search', data.rosterPage.search);
    if (currentRosterPage > 1) params.set('page', String(currentRosterPage));
    if (data.scheduledCampaignsPage.search) params.set('emailSearch', data.scheduledCampaignsPage.search);
    if (page > 1) params.set('emailPage', String(page));
    const query = params.toString();
    return query ? `/classes/${data.session.id}?${query}` : `/classes/${data.session.id}`;
  }
</script>

<svelte:head>
  <title>{data.session.courseName} · Class</title>
</svelte:head>

<section class="band">
  <div>
    <div class="section-heading compact">
      <div>
        <p class="eyebrow">Class roster</p>
        <h2>{data.session.courseName}</h2>
      </div>
      <a class="button-link" href={data.returnTo || '/classes'}>Back</a>
    </div>
    <p class="body-copy">{formatClassSchedule(data.session)} · {data.session.location}</p>
    {#if form?.message || data.actionMessage}
      <p class={form?.error ? 'error spaced' : 'success spaced'}>{form?.message || data.actionMessage}</p>
    {/if}
    <section class="panel-form spaced">
      <div class="section-heading compact">
        <div>
          <p class="eyebrow">Automatic scheduled emails</p>
          <h3>Emails added automatically</h3>
        </div>
      </div>
      <p class="body-copy">These scheduled emails are created automatically for this class. Changes here affect future unsent emails while preserving emails already sent.</p>
      <div class="list">
        {#each data.defaultTemplates as defaultTemplate}
          <article class="row-card">
            <div>
              <strong>{purposeLabel(defaultTemplate.purpose)}</strong>
              <p>{defaultTemplate.templateName} · {timingLabel(defaultTemplate.sendOffsetMinutes)}</p>
            </div>
            <span class="pill">Automatic</span>
          </article>
        {:else}
          <p class="empty">No automatic scheduled emails are configured for this class.</p>
        {/each}
      </div>
    </section>
    <section class="panel-form spaced">
      <div class="section-heading compact">
        <div>
          <p class="eyebrow">Scheduled emails</p>
          <h3>Scheduled emails for this class</h3>
        </div>
      </div>
      <form class="inline-filters" method="GET" action={`/classes/${data.session.id}`}>
        {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
        {#if data.rosterPage.search}<input name="search" type="hidden" value={data.rosterPage.search} />{/if}
        {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
        <label>
          <span class="sr-only">Search scheduled emails</span>
          <input name="emailSearch" value={classEmailSearch} placeholder="Search scheduled emails" />
        </label>
        <button class="secondary" type="submit">Search</button>
      </form>
      <p class="help-text">Showing {data.scheduledCampaigns.length} of {data.scheduledCampaignsPage.total} scheduled emails.</p>
      <div class="list">
        {#each data.scheduledCampaigns as campaign}
          <article class="row-card tall">
            <div>
              <a href={`/scheduled-emails/${campaign.id}?returnTo=${encodeURIComponent(classDetailReturnTo)}`}><strong>{campaign.name}</strong></a>
              <p>Sends {formatDateTime(campaign.scheduledFor)} · {campaign.templateName}</p>
              <p>
                {campaign.source === 'course_default' ? 'Automatic' : 'Added for this class'}
                · {scheduledEmailSendSummary(campaign)}
              </p>
            </div>
            <span class={['pill', { good: campaign.readyToSend }]}>{scheduledEmailStatusLabel(campaign.readyToSend)}</span>
          </article>
        {:else}
          <p class="empty">No emails are scheduled for this class yet.</p>
        {/each}
      </div>
      {#if totalClassEmailsPages > 1}
        <nav class="pagination" aria-label="Scheduled email pages">
          <a class="button-link" aria-disabled={currentClassEmailsPage === 1} href={classEmailsPageHref(Math.max(currentClassEmailsPage - 1, 1))}>Previous</a>
          <span>Page {currentClassEmailsPage} of {totalClassEmailsPages}</span>
          <a
            class="button-link"
            aria-disabled={currentClassEmailsPage >= totalClassEmailsPages}
            href={classEmailsPageHref(Math.min(currentClassEmailsPage + 1, totalClassEmailsPages))}
          >
            Next
          </a>
        </nav>
      {/if}
    </section>
    <section class="spaced">
      <div class="section-heading compact">
        <div>
          <p class="eyebrow">Roster and prep</p>
          <h3>Students</h3>
        </div>
      </div>
      <form class="inline-filters" method="GET" action={`/classes/${data.session.id}`}>
        {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
        {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
        {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
        <label>
          <span class="sr-only">Search students</span>
          <input name="search" value={rosterSearch} placeholder="Search students" />
        </label>
        <button class="secondary" type="submit">Search</button>
      </form>
      <form method="POST" action="?/enrollContact" class="inline-filters enroll-student-form" {@attach enhance()}>
        {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
        {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
        {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
        {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
        {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
        <ContactMultiSelect contacts={data.contactOptions} name="contactId" legend="Student" mode="single" addHref={addContactHref} addLabel="Add contact" />
        <button type="submit">Enroll</button>
      </form>
      <p class="help-text">Showing {data.roster.length} of {data.rosterPage.total} students.</p>
      <div class="list">
      {#each data.roster as contact}
        {const checklist = $derived(checklistForContact(contact.id))}
        <article class="row-card">
          <div>
            <strong>{contact.firstName} {contact.lastName}</strong>
            <p>{contact.email}</p>
            {#if checklist.length}
              <div class="student-prep-items" aria-label={`Prep items for ${contact.firstName} ${contact.lastName}`}>
                <p class="prep-label">Prep items</p>
                {#each checklist as item}
                  <form method="POST" action="?/toggleChecklistItem" {@attach enhance()}>
                    {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
                    {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
                    {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
                    {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
                    {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
                    <input name="contactId" type="hidden" value={contact.id} />
                    <input name="itemScope" type="hidden" value={item.itemScope} />
                    <input name="itemId" type="hidden" value={item.itemId} />
                    <input name="completed" type="hidden" value={item.completed ? 'false' : 'true'} />
                    <button class={['checklist-toggle', { good: item.completed }]} type="submit">
                      <span aria-hidden="true">{item.completed ? '✓' : '□'}</span>
                      {item.label}
                    </button>
                  </form>
                {/each}
              </div>
            {/if}
          </div>
          <form method="POST" action="?/unenrollContact" {@attach enhance()}>
            {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
            {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
            {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
            {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
            {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
            <input name="contactId" type="hidden" value={contact.id} />
            <button class="secondary" type="submit">Unenroll</button>
          </form>
        </article>
      {:else}
        <p class="empty">No students enrolled.</p>
      {/each}
      </div>
      {#if totalRosterPages > 1}
        <nav class="pagination" aria-label="Roster pages">
          <a class="button-link" aria-disabled={currentRosterPage === 1} href={rosterPageHref(Math.max(currentRosterPage - 1, 1))}>Previous</a>
          <span>Page {currentRosterPage} of {totalRosterPages}</span>
          <a
            class="button-link"
            aria-disabled={currentRosterPage >= totalRosterPages}
            href={rosterPageHref(Math.min(currentRosterPage + 1, totalRosterPages))}
          >
            Next
          </a>
        </nav>
      {/if}
    </section>
  </div>

  <div class="form-stack">
    <form method="POST" action="?/updateClassSession" class="panel-form" {@attach enhance()}>
      <h3>Edit class</h3>
      {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
      {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
      {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
      {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
      {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
      <SearchSelect
        name="courseTypeId"
        label="Course"
        options={courseOptions}
        value={data.session.courseTypeId}
        placeholder="Search courses"
        addHref={appDataAddHref}
        addLabel="Add course"
        searchHref="/courses/search"
        required
      />
      <SearchSelect
        name="locationId"
        label="Location"
        options={locationOptions}
        value={data.session.locationId}
        placeholder="Search locations"
        addHref={appDataAddHref}
        addLabel="Add location"
        searchHref="/locations/search"
        required
      />
      <label>Start date<input bind:value={editStartsOn} name="startsOn" type="date" required /></label>
      <label>End date<input bind:value={editEndsOn} name="endsOn" type="date" oninput={() => (editEndDateTouched = true)} required /></label>
      <label>Start time<input name="startTime" type="time" value={data.session.startTime} /></label>
      <label>Notes<textarea name="notes" rows="3">{data.session.notes}</textarea></label>
      <button type="submit">Update class</button>
    </form>
    <form method="POST" action="?/previewClassEmail" class="panel-form" {@attach enhance()}>
      <h3>Create scheduled email</h3>
      {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
      {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
      {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
      {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
      {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
      <SearchSelect
        name="emailChoice"
        label="Template"
        options={templateOptions}
        value={form?.emailChoice ?? ''}
        placeholder="Choose email template"
        addHref={addTemplateHref}
        addLabel="Add template"
        searchHref="/templates/search"
        required
      />
      <button type="submit">Preview student emails</button>
    </form>
    {#if form?.previews}
      <section class="panel-form">
        <h3>Scheduled email preview</h3>
        <p class="body-copy">Will create one scheduled email for this class. Each student gets their own message.</p>
        <div class="list">
          {#each form.previews as preview}
            <article class="row-card tall">
              <div>
                <strong>{preview.contact.firstName} {preview.contact.lastName}</strong>
                <p>{preview.subject}</p>
                <p>{preview.body}</p>
                {#if preview.missing.length}<p class="error">Missing template fields: {preview.missing.join(', ')}</p>{/if}
                {#if preview.skipped}<p class="error">Skipped because: {preview.reason}</p>{/if}
              </div>
            </article>
          {/each}
        </div>
        <form method="POST" action="?/scheduleClassEmail" class="inline-edit-form" {@attach enhance()}>
          {#if form?.returnTo}<input name="returnTo" type="hidden" value={form.returnTo} />{/if}
          {#if form?.search}<input name="search" type="hidden" value={form.search} />{/if}
          {#if form?.page}<input name="page" type="hidden" value={form.page} />{/if}
          {#if form?.emailSearch}<input name="emailSearch" type="hidden" value={form.emailSearch} />{/if}
          {#if form?.emailPage}<input name="emailPage" type="hidden" value={form.emailPage} />{/if}
          <input name="templateId" type="hidden" value={form.templateId} />
          <input name="defaultPurpose" type="hidden" value={form.defaultPurpose ?? ''} />
          <input name="defaultLabel" type="hidden" value={form.defaultLabel ?? ''} />
          <input name="sendOffsetMinutes" type="hidden" value={form.sendOffsetMinutes ?? ''} />
          <input name="previewToken" type="hidden" value={form.previewToken} />
          <label>Send at<input name="scheduledFor" type="datetime-local" value={form.suggestedScheduledFor ?? ''} required /></label>
          <button type="submit">Create scheduled email</button>
        </form>
      </section>
    {/if}
    <form method="POST" action="?/importCsv" enctype="multipart/form-data" class="panel-form" {@attach enhance()}>
      <h3>Import CSV roster</h3>
      {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
      {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
      {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
      {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
      {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
      <a class="button-link" href="/classes/roster-template.csv">Download CSV template</a>
      <label>CSV file<input name="csvFile" type="file" accept=".csv,text/csv" required /></label>
      <button type="submit">Import CSV</button>
    </form>
    {#if aiImageImportReady}
      <form method="POST" action="?/importImage" enctype="multipart/form-data" class="panel-form" data-local-busy {@attach enhance(showImageImportBusy)}>
        <h3>Import roster photo</h3>
        {#if data.returnTo}<input name="returnTo" type="hidden" value={data.returnTo} />{/if}
        {#if rosterSearch}<input name="search" type="hidden" value={rosterSearch} />{/if}
        {#if currentRosterPage > 1}<input name="page" type="hidden" value={currentRosterPage} />{/if}
        {#if data.scheduledCampaignsPage.search}<input name="emailSearch" type="hidden" value={data.scheduledCampaignsPage.search} />{/if}
        {#if currentClassEmailsPage > 1}<input name="emailPage" type="hidden" value={currentClassEmailsPage} />{/if}
        {#if importingImage}<BusyOverlay message="Importing roster image..." />{/if}
        <label>Roster photo or image<input name="imageFile" type="file" accept="image/*" capture="environment" required /></label>
        <button type="submit" disabled={importingImage}>Extract students from image</button>
      </form>
    {:else}
      <section class="panel-form">
        <h3>Import roster photo</h3>
        <p class="body-copy">Connect AI assistance and choose a vision-capable model in Settings to import a roster photo or screenshot.</p>
      </section>
    {/if}
  </div>
</section>

<style>
  .inline-filters,
  .pagination {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 12px 0;
  }

  .student-prep-items {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
  }

  .prep-label {
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 700;
    margin: 0 4px 0 0;
    text-transform: uppercase;
  }

  .checklist-toggle {
    min-height: 36px;
  }
</style>
