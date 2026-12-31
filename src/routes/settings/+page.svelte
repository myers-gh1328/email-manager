<script lang="ts">
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import { enhance } from '$app/forms';
  import BusyOverlay from '#lib/BusyOverlay.svelte';

  let { data, form } = $props();
  let busyMessage = $state('');
  let smtpAuthMethod = $state('');
  let smtpHost = $state('');
  let smtpPort = $state('');
  let smtpAllowSelfSignedCertificate = $state(false);
  let smtpUser = $state('');
  let smtpFrom = $state('');
  let microsoftTenantId = $state('');
  let initialized = $state(false);
  let replySyncHost = $state('');
  let replySyncPort = $state('');
  let replySyncTls = $state(true);
  let replySyncAllowSelfSignedCertificate = $state(false);
  let replySyncUsername = $state('');
  let replySyncMode = $state<'imap' | 'disabled'>('imap');
  let externalSignOnProvider = $state('google');
  let settingsSearch = $state('');
  let appDataSearch = $derived(data.courseTypesPage.search ?? '');
  let appDataTotal = $derived(Math.max(data.courseTypesPage.total, data.locationsPage.total, data.checklistItemsPage.total));
  let currentAppDataPage = $derived(Math.floor(data.courseTypesPage.offset / data.courseTypesPage.limit) + 1);
  let totalAppDataPages = $derived(Math.max(Math.ceil(appDataTotal / data.courseTypesPage.limit), 1));
  let appDataClearHref = $derived(data.returnTo ? `/settings?section=app-data&returnTo=${encodeURIComponent(data.returnTo)}` : '/settings?section=app-data');

  $effect(() => {
    if (!initialized) {
      smtpAuthMethod = data.settings.smtpAuthMethod;
      smtpHost = data.settings.smtpHost;
      smtpPort = data.settings.smtpPort;
      smtpAllowSelfSignedCertificate = data.settings.smtpAllowSelfSignedCertificate;
      smtpUser = data.settings.smtpUser;
      smtpFrom = data.settings.smtpFrom;
      microsoftTenantId = data.settings.microsoftTenantId;
      replySyncHost = data.settings.replySyncHost;
      replySyncPort = data.settings.replySyncPort;
      replySyncTls = data.settings.replySyncTls;
      replySyncAllowSelfSignedCertificate = data.settings.replySyncAllowSelfSignedCertificate;
      replySyncUsername = data.settings.replySyncUsername;
      replySyncMode = data.settings.replySyncMode;
      externalSignOnProvider = data.externalSignOn.provider || 'google';
      initialized = true;
    }
  });

  function applySmtpPreset(provider: 'gmail' | 'fastmail' | 'outlook' | 'proton') {
    const current = { authMethod: smtpAuthMethod, host: smtpHost, port: smtpPort };
    let next: typeof current;
    if (provider === 'gmail') {
      next = { authMethod: 'password', host: 'smtp.gmail.com', port: '465' };
    } else if (provider === 'fastmail') {
      next = { authMethod: 'password', host: 'smtp.fastmail.com', port: '465' };
    } else if (provider === 'proton') {
      next = { authMethod: 'password', host: 'smtp.protonmail.ch', port: '587' };
    } else {
      next = { authMethod: 'microsoft-oauth2', host: 'smtp.office365.com', port: '587' };
    }

    if (presetWouldOverwrite(current, next) && !window.confirm('Apply this preset and replace the current SMTP host, port, and authentication method?')) {
      return;
    }

    smtpAuthMethod = next.authMethod;
    smtpHost = next.host;
    smtpPort = next.port;
    smtpAllowSelfSignedCertificate = false;
    if (provider === 'proton') replySyncMode = 'disabled';
    if (provider === 'outlook') {
      microsoftTenantId ||= 'common';
    }
  }

  function presetWouldOverwrite(
    current: { authMethod: string; host: string; port: string },
    next: { authMethod: string; host: string; port: string }
  ) {
    return Boolean(
      (current.authMethod && current.authMethod !== next.authMethod) ||
      (current.host && current.host !== next.host) ||
      (current.port && current.port !== next.port)
    );
  }

  function preserveFormState(message = 'Saving settings...') {
    busyMessage = message;
    return async ({ update }: { update: (options?: { reset?: boolean }) => Promise<void> }) => {
      try {
        await update({ reset: false });
      } finally {
        busyMessage = '';
      }
    };
  }

  function clearAfterAdd({ formElement }: { formElement: HTMLFormElement }) {
    return async ({ result, update }: { result: { type: string }; update: () => Promise<void> }) => {
      if (result.type === 'redirect') formElement.reset();
      await update();
    };
  }

  function applyImapPreset(provider: 'gmail' | 'fastmail' | 'outlook' | 'proton-bridge') {
    replySyncMode = 'imap';
    replySyncTls = provider !== 'proton-bridge';
    replySyncPort = provider === 'proton-bridge' ? '1143' : '993';
    replySyncAllowSelfSignedCertificate = provider === 'proton-bridge';
    if (provider === 'gmail') replySyncHost = 'imap.gmail.com';
    if (provider === 'fastmail') replySyncHost = 'imap.fastmail.com';
    if (provider === 'outlook') replySyncHost = 'outlook.office365.com';
    if (provider === 'proton-bridge') replySyncHost = '127.0.0.1';
  }

  function noticeClass(message: string) {
    return message.includes('accepted') || message.includes('connected') || message.includes('saved') || message.includes('updated') || message.includes(' added') || message.includes('removed')
      ? 'success spaced'
      : 'error spaced';
  }

  function sectionMatches(title: string, terms: string[]) {
    const query = settingsSearch.trim().toLowerCase();
    if (!query) return true;
    return [title, ...terms].join(' ').toLowerCase().includes(query);
  }

  function sectionOpen(section: string) {
    return Boolean(settingsSearch.trim()) || data.openSection === section;
  }

  function externalSignOnRedirectUri() {
    return externalSignOnProvider === 'entra'
      ? data.externalSignOnRedirectUris.entra
      : data.externalSignOnRedirectUris.google;
  }

  function appDataPageHref(page: number) {
    const params = new SvelteURLSearchParams();
    params.set('section', 'app-data');
    if (data.returnTo) params.set('returnTo', data.returnTo);
    if (data.courseTypesPage.search) params.set('appDataSearch', data.courseTypesPage.search);
    if (page > 1) params.set('appDataPage', String(page));
    return `/settings?${params.toString()}`;
  }
</script>

<svelte:head>
  <title>Settings · Training Communications Studio</title>
</svelte:head>

<section class="band settings-page">
  <div class="settings-intro">
    <div class="section-heading compact">
      <div>
        <p class="eyebrow">Settings</p>
        <h2>Local service, SMTP, AI, and remote access</h2>
      </div>
    </div>
    <p class="body-copy">Remote access is provider-neutral. Use these settings with Cloudflare Tunnel, Tailscale, or another reverse proxy after setting a strong app secret and admin password.</p>
    {#if form?.message || data.message}<p class={form && 'error' in form && form.error ? 'error spaced' : noticeClass(form?.message || data.message)}>{form?.message || data.message}</p>{/if}
    {#if busyMessage}<BusyOverlay message={busyMessage} />{/if}
    <label class="settings-search">
      Search settings
      <input bind:value={settingsSearch} placeholder="Agent, SMTP, password, schedule" />
    </label>
  </div>

  <div class="settings-grid">
    {#if sectionMatches('Profile and signature', ['identity instructor name email signature template'])}
    <details class="settings-section settings-panel" open={sectionOpen('profile')}>
      <summary>Profile and Signature</summary>
    <form method="POST" action="?/updateProfile" class="panel-form" {@attach enhance()}>
      <div>
        <p class="eyebrow">Identity</p>
        <h3>Profile and signature</h3>
      </div>
      <label>
        Instructor name
        <input name="instructorName" value={data.settings.instructorName} />
        <span class="help-text">Used in email templates when you include <code>{'{{instructorName}}'}</code>.</span>
      </label>
      <label>
        Global email signature
        <textarea name="emailSignature" rows="5" placeholder="Your name&#10;Instructor&#10;Phone / website">{data.settings.emailSignature}</textarea>
        <span class="help-text">Automatically appended to every SMTP message. HTML is generated in the background.</span>
      </label>
      <button type="submit">Save profile</button>
    </form>
    </details>
    {/if}

    {#if sectionMatches('Email Sending', ['sending controls scheduled sending email test mode schedule automation'])}
    <details class="settings-section settings-panel" open={sectionOpen('email-sending')}>
      <summary>Email Sending</summary>
    <form method="POST" action="?/updateDelivery" class="panel-form" {@attach enhance()}>
      <div>
        <p class="eyebrow">Sending</p>
        <h3>Sending controls</h3>
      </div>
      <div class="toggle-grid">
        <label class="check with-help">
          <span><input name="outboundKillSwitchEnabled" type="checkbox" checked={data.settings.outboundKillSwitchEnabled} /> Pause all outbound email</span>
          <small>Blocks scheduled emails, direct email, SMTP tests, and test-mode reroutes until turned off.</small>
        </label>
        <label class="check with-help">
          <span><input name="schedulerEnabled" type="checkbox" checked={data.settings.schedulerEnabled} /> Scheduled sending</span>
          <small>When on, scheduled emails marked ready can send automatically while the app server is running.</small>
        </label>
        <label class="check with-help">
          <span><input name="emailTestModeEnabled" type="checkbox" checked={data.settings.emailTestModeEnabled} /> Email test mode</span>
          <small>Redirects outbound email to the From address and pauses automatic scheduled sends.</small>
        </label>
      </div>
      <div class="split">
        <label>
          Direct email recipient limit
          <input name="outboundDirectMaxRecipients" type="number" min="1" max="25" value={data.settings.outboundDirectMaxRecipients} />
          <span class="help-text">Default 12. Hard maximum 25.</span>
        </label>
        <label>
          Seconds between sends
          <input name="outboundPacingSeconds" type="number" min="2" max="300" value={data.settings.outboundPacingSeconds} />
          <span class="help-text">Default 5. Cannot be faster than 2 seconds.</span>
        </label>
      </div>
      <div class="split">
        <label>
          Max sends per minute
          <input name="outboundMaxPerMinute" type="number" min="1" max="30" value={data.settings.outboundMaxPerMinute} />
          <span class="help-text">Default 10. Hard maximum 30.</span>
        </label>
        <label>
          Max sends per hour
          <input name="outboundMaxPerHour" type="number" min="1" max="300" value={data.settings.outboundMaxPerHour} />
          <span class="help-text">Default 50. Hard maximum 300.</span>
        </label>
      </div>
      <button type="submit">Save sending controls</button>
    </form>
    </details>
    {/if}

    {#if sectionMatches('Courses, Locations, and Prep Tasks', ['course types locations prep tasks setup checklist class data app data'])}
    <details class="settings-section settings-panel wide" open={sectionOpen('app-data')}>
      <summary>Courses, Locations, and Prep Tasks</summary>
      <div class="panel-form">
        <div>
          <p class="eyebrow">Class setup</p>
          <h3>Course types, locations, and class prep</h3>
          <p class="help-text">Manage the lists used when creating classes. Scheduled email setup stays with the selected class workflow.</p>
        </div>
        <form class="inline-filters" method="GET" action="/settings">
          <input type="hidden" name="section" value="app-data" />
          {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
          <label>
            Search class setup
            <input name="appDataSearch" value={appDataSearch} placeholder="Course, location, or prep task" />
          </label>
          <button type="submit">Search</button>
          {#if data.courseTypesPage.search}<a class="button-link" href={appDataClearHref}>Clear</a>{/if}
        </form>
        <p class="help-text">
          Showing {data.courseTypes.length} course type{data.courseTypes.length === 1 ? '' : 's'},
          {data.locations.length} location{data.locations.length === 1 ? '' : 's'}, and
          {data.checklistItems.length} prep task{data.checklistItems.length === 1 ? '' : 's'}.
        </p>

        <section class="app-data-block">
          <h3>Course types</h3>
          <div class="app-data-list">
            {#each data.courseTypes as course}
              <form method="POST" action="?/updateCourse" class="inline-edit-form" {@attach enhance()}>
                <input type="hidden" name="courseId" value={course.id} />
                {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
                {#if appDataSearch}<input type="hidden" name="appDataSearch" value={appDataSearch} />{/if}
                {#if currentAppDataPage > 1}<input type="hidden" name="appDataPage" value={currentAppDataPage} />{/if}
                <label>Name<input name="name" value={course.name} required /></label>
                <label>Description<textarea name="description" rows="2">{course.description}</textarea></label>
                <button type="submit">Save</button>
              </form>
            {/each}
            {#if data.courseTypes.length === 0}<p class="muted">No course types yet.</p>{/if}
          </div>
          <form method="POST" action="?/createCourse" class="inline-edit-form add-row" {@attach enhance()}>
            {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
            {#if appDataSearch}<input type="hidden" name="appDataSearch" value={appDataSearch} />{/if}
            {#if currentAppDataPage > 1}<input type="hidden" name="appDataPage" value={currentAppDataPage} />{/if}
            <label>New course type<input name="name" required /></label>
            <label>Description<textarea name="description" rows="2"></textarea></label>
            <button type="submit">Add course type</button>
          </form>
        </section>

        <section class="app-data-block">
          <h3>Locations</h3>
          <div class="app-data-list">
            {#each data.locations as location}
              <form method="POST" action="?/updateLocation" class="inline-edit-form" {@attach enhance()}>
                <input type="hidden" name="locationId" value={location.id} />
                {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
                {#if appDataSearch}<input type="hidden" name="appDataSearch" value={appDataSearch} />{/if}
                {#if currentAppDataPage > 1}<input type="hidden" name="appDataPage" value={currentAppDataPage} />{/if}
                <label>Name<input name="name" value={location.name} required /></label>
                <label>Address<textarea name="address" rows="2">{location.address}</textarea></label>
                <input type="hidden" name="phone" value={location.phone} />
                <input type="hidden" name="website" value={location.website} />
                <input type="hidden" name="parkingNotes" value={location.parkingNotes} />
                <input type="hidden" name="meetingInstructions" value={location.meetingInstructions} />
                <input type="hidden" name="notes" value={location.notes} />
                <button type="submit">Save</button>
              </form>
            {/each}
            {#if data.locations.length === 0}<p class="muted">No locations yet.</p>{/if}
          </div>
          <form method="POST" action="?/createLocation" class="inline-edit-form add-row" {@attach enhance()}>
            {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
            {#if appDataSearch}<input type="hidden" name="appDataSearch" value={appDataSearch} />{/if}
            {#if currentAppDataPage > 1}<input type="hidden" name="appDataPage" value={currentAppDataPage} />{/if}
            <label>New location<input name="name" required /></label>
            <label>Address<textarea name="address" rows="2"></textarea></label>
            <button type="submit">Add location</button>
          </form>
        </section>

        <section class="app-data-block">
          <h3>Prep tasks</h3>
          <div class="app-data-list">
            {#each data.checklistItems as item}
              <form method="POST" action="?/updateChecklistItem" class="inline-edit-form compact-row" {@attach enhance()}>
                <input type="hidden" name="itemId" value={item.id} />
                {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
                {#if appDataSearch}<input type="hidden" name="appDataSearch" value={appDataSearch} />{/if}
                {#if currentAppDataPage > 1}<input type="hidden" name="appDataPage" value={currentAppDataPage} />{/if}
                <label>Task<input name="label" value={item.label} required /></label>
                <div class="button-row">
                  <button type="submit">Save</button>
                  <button class="danger" type="submit" formaction="?/deleteChecklistItem">Delete</button>
                </div>
              </form>
            {/each}
            {#if data.checklistItems.length === 0}<p class="muted">No prep tasks yet.</p>{/if}
          </div>
          <form method="POST" action="?/createChecklistItem" class="inline-edit-form compact-row add-row" {@attach enhance()}>
            {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
            {#if appDataSearch}<input type="hidden" name="appDataSearch" value={appDataSearch} />{/if}
            {#if currentAppDataPage > 1}<input type="hidden" name="appDataPage" value={currentAppDataPage} />{/if}
            <label>New prep task<input name="label" required /></label>
            <button type="submit">Add prep task</button>
          </form>
        </section>
        {#if totalAppDataPages > 1}
          <nav class="pagination" aria-label="App data pages">
            <a class="button-link" aria-disabled={currentAppDataPage === 1} href={appDataPageHref(Math.max(currentAppDataPage - 1, 1))}>Previous</a>
            <span>Page {currentAppDataPage} of {totalAppDataPages}</span>
            <a
              class="button-link"
              aria-disabled={currentAppDataPage >= totalAppDataPages}
              href={appDataPageHref(Math.min(currentAppDataPage + 1, totalAppDataPages))}
            >
              Next
            </a>
          </nav>
        {/if}
      </div>
    </details>
    {/if}

    {#if sectionMatches('SMTP and provider authentication', ['smtp email account provider authentication microsoft outlook gmail fastmail password test send'])}
    <details class="settings-section settings-panel wide" open={sectionOpen('smtp')}>
      <summary>SMTP and Provider Authentication</summary>
    <form method="POST" action="?/updateSmtp" class="panel-form" {@attach enhance(() => preserveFormState('Saving SMTP settings...'))}>
      <div class="panel-title-row">
        <div>
          <p class="eyebrow">Email account</p>
          <h3>SMTP and provider authentication</h3>
        </div>
        {#if data.settings.microsoftRefreshTokenConfigured}<span class="pill good">Outlook connected</span>{/if}
      </div>
      <div class="button-row">
        <button class="secondary" type="button" onclick={() => applySmtpPreset('gmail')}>Gmail preset</button>
        <button class="secondary" type="button" onclick={() => applySmtpPreset('fastmail')}>Fastmail preset</button>
        <button class="secondary" type="button" onclick={() => applySmtpPreset('proton')}>Proton SMTP preset</button>
        <button class="secondary" type="button" onclick={() => applySmtpPreset('outlook')}>Outlook OAuth preset</button>
      </div>
      <div class="toggle-grid">
        <label class="check with-help">
          <span><input name="smtpAuthMethod" type="radio" value="password" bind:group={smtpAuthMethod} /> Password / app password</span>
          <small>Use this for Gmail, Fastmail, or custom SMTP providers that support app passwords.</small>
        </label>
        <label class="check with-help">
          <span><input name="smtpAuthMethod" type="radio" value="microsoft-oauth2" bind:group={smtpAuthMethod} /> Microsoft OAuth2</span>
          <small>Use Microsoft sign-in for Outlook or Microsoft 365 SMTP. No app password is used.</small>
        </label>
      </div>
      <div class="split">
        <label>
          Host
          <input name="smtpHost" bind:value={smtpHost} />
          <span class="help-text">The outgoing mail server from your email provider, for example <code>smtp.gmail.com</code>. Proton SMTP uses <code>smtp.protonmail.ch</code>.</span>
        </label>
        <label>
          Port
          <input name="smtpPort" bind:value={smtpPort} />
          <span class="help-text">Usually 587. Use 465 only if your provider says to use SSL SMTP.</span>
        </label>
      </div>
      <label class="check with-help">
        <span><input name="smtpAllowSelfSignedCertificate" type="checkbox" bind:checked={smtpAllowSelfSignedCertificate} /> Trust the local Bridge certificate</span>
        <small>Use only with Proton Bridge on localhost. Certificate verification remains required for remote SMTP servers.</small>
      </label>
      <div class="split">
        <label>
          Username
          <input name="smtpUser" bind:value={smtpUser} />
          <span class="help-text">Often your full email address. Some providers let this stay blank.</span>
        </label>
        <label>
          From address
          <input name="smtpFrom" bind:value={smtpFrom} />
          <span class="help-text">The email address students will see as the sender.</span>
        </label>
      </div>
      {#if smtpAuthMethod === 'password'}
        <label>
          Password
          <input name="smtpPassword" type="password" placeholder={data.settings.smtpPasswordConfigured ? 'Configured' : ''} />
          <span class="help-text">Use an app password if your email provider offers one. Leave blank to keep the current saved password.</span>
        </label>
      {:else}
        <section class="stack">
          <h3>Microsoft OAuth2</h3>
          <div class="setup-note">
            <p class="help-text">Create a Microsoft Entra app registration before connecting Outlook:</p>
            <ol>
              <li>In Microsoft Entra admin center, create an app registration named <strong>Training Communications Studio</strong>.</li>
              <li>Set supported account types to the accounts you want to use. Use personal Microsoft accounts if you send from Outlook.com.</li>
              <li>Add a web redirect URI exactly matching <code>{data.microsoftRedirectUri}</code>.</li>
              <li>Create a client secret and paste its value below before it expires from the Entra screen.</li>
              <li>Under API permissions, add delegated permission <code>Office 365 Exchange Online / SMTP.Send</code>. The sign-in flow will also request <code>offline_access</code>.</li>
            </ol>
          </div>
          <div class="split">
            <label>
              Tenant ID
              <input name="microsoftTenantId" bind:value={microsoftTenantId} placeholder="common" />
              <span class="help-text">Use <code>common</code> for Outlook.com or multi-tenant sign-in, or your Microsoft tenant ID for one organization.</span>
            </label>
            <label>
              Client ID
              <input name="microsoftClientId" value={data.settings.microsoftClientId} />
              <span class="help-text">Application client ID from Microsoft Entra app registration.</span>
            </label>
          </div>
          <label>
            Client secret
            <input name="microsoftClientSecret" type="password" placeholder={data.settings.microsoftClientSecretConfigured ? 'Configured' : ''} />
            <span class="help-text">Leave blank to keep the current saved secret.</span>
          </label>
          <div class="button-row">
            <button type="submit">Save SMTP settings</button>
            <button type="submit" formaction="?/saveAndConnectMicrosoft">Save and connect Outlook</button>
          </div>
        </section>
      {/if}
      {#if smtpAuthMethod === 'password'}<button type="submit">Save SMTP settings</button>{/if}
    </form>
    </details>
    {/if}

    {#if sectionMatches('Remote Access', ['network public base url tunnel cloudflare tailscale proxy secure cookies'])}
    <details class="settings-section settings-panel" open={sectionOpen('remote-access')}>
      <summary>Remote Access</summary>
    <form method="POST" action="?/updateRemoteAccess" class="panel-form" {@attach enhance()}>
      <div>
        <p class="eyebrow">Network</p>
        <h3>Remote access</h3>
      </div>
      <label>
        Public base URL
        <input name="publicBaseUrl" value={data.settings.publicBaseUrl} placeholder="https://mail.example.com" />
        <span class="help-text">Only needed if you open this app from another device or through a tunnel such as Cloudflare. Leave blank for local-only use.</span>
      </label>
      <div class="toggle-grid">
        <label class="check with-help">
          <span><input name="remoteAccessEnabled" type="checkbox" checked={data.settings.remoteAccessEnabled} /> Remote-ready mode</span>
          <small>Use this when exposing the app through a secure tunnel or reverse proxy.</small>
        </label>
        <label class="check with-help">
          <span><input name="trustedProxyEnabled" type="checkbox" checked={data.settings.trustedProxyEnabled} /> Trusted proxy headers</span>
          <small>Turn on only when a trusted service, such as your tunnel, is the only way people can reach the app.</small>
        </label>
      </div>
      <div class="setup-note">
        <p class="help-text">
          Secure cookies are controlled by an environment variable, not this form:
          <code>SCUBA_EMAIL_SECURE_COOKIES=true</code>.
          Set it wherever you start the app when serving through HTTPS, then restart the app.
        </p>
        {#if data.remoteStatus.enabled && data.remoteStatus.blockedReasons.length}
          <ul>
            {#each data.remoteStatus.blockedReasons as reason}
              <li>{reason}</li>
            {/each}
          </ul>
        {:else if data.remoteStatus.enabled}
          <p class="success">Remote access hardening checks are passing.</p>
        {/if}
      </div>
      <button type="submit">Save remote access</button>
    </form>
    </details>
    {/if}

    {#if sectionMatches('Automation', ['optional tools ai endpoint model vision schedule automation local server'])}
    <details class="settings-section settings-panel" open={sectionOpen('automation')}>
      <summary>Automation</summary>
    <form method="POST" action="?/updateAi" class="panel-form" {@attach enhance()}>
      <div>
        <p class="eyebrow">Optional tools</p>
        <h3>AI endpoint</h3>
      </div>
      <div class="toggle-grid">
        <label class="check with-help">
          <span><input name="aiEnabled" type="checkbox" checked={data.settings.aiEnabled} /> AI assistance</span>
          <small>Enables template drafting with this installation's AI endpoint. Email sending still requires your explicit action.</small>
        </label>
        <label class="check with-help">
          <span><input name="aiVisionEnabled" type="checkbox" checked={data.settings.aiVisionEnabled} /> AI endpoint supports vision</span>
          <small>Turn this on only when the configured AI endpoint can read images. It enables screenshot roster import.</small>
        </label>
      </div>
      <p class="help-text">
        {#if data.settings.aiEndpointConfigured}
          This installation's AI endpoint and model are set by its deployment configuration.
        {:else}
          No AI endpoint is configured for this installation. Set <code>SCUBA_EMAIL_AI_BASE_URL</code> in the app environment to enable AI assistance.
        {/if}
      </p>
      <div class="button-row">
        <button type="submit">Save AI settings</button>
      </div>
    </form>
    </details>
    {/if}

    {#if sectionMatches('Reply Sync', ['imap inbox replies polling manual sync email replies'])}
    <details class="settings-section settings-panel" open={sectionOpen('reply-sync')}>
      <summary>Reply Sync</summary>
      <form method="POST" action="?/updateReplySync" class="panel-form" {@attach enhance()}>
        <div>
          <p class="eyebrow">Replies</p>
          <h3>Show replies to sent email</h3>
          <p class="help-text">Connect an IMAP inbox for the same address you send from, or turn this off for providers that do not expose IMAP to this app.</p>
        </div>
        <div class="toggle-grid">
          <label class="check with-help">
            <span><input name="replySyncMode" type="radio" value="imap" bind:group={replySyncMode} /> IMAP reply sync</span>
            <small>Imports only replies to emails this app sent. It does not read your inbox as a general mailbox.</small>
          </label>
          <label class="check with-help">
            <span><input name="replySyncMode" type="radio" value="disabled" bind:group={replySyncMode} /> No reply sync</span>
            <small>Use this for Proton Mail or any provider where replies cannot be checked through IMAP.</small>
          </label>
        </div>
        <div class="button-row">
          <button class="secondary" type="button" onclick={() => applyImapPreset('gmail')}>Gmail preset</button>
          <button class="secondary" type="button" onclick={() => applyImapPreset('fastmail')}>Fastmail preset</button>
          <button class="secondary" type="button" onclick={() => applyImapPreset('outlook')}>Outlook preset</button>
          <button class="secondary" type="button" onclick={() => applyImapPreset('proton-bridge')}>Proton Bridge preset</button>
        </div>
        {#if replySyncMode === 'imap'}
          <div class="split">
            <label>
              Incoming mail server
              <input name="replySyncHost" bind:value={replySyncHost} placeholder="imap.example.com" />
              <span class="help-text">This is the IMAP server from your email provider.</span>
            </label>
            <label>
              Port
              <input name="replySyncPort" bind:value={replySyncPort} />
              <span class="help-text">Usually 993.</span>
            </label>
          </div>
          <label class="check with-help">
            <span><input name="replySyncTls" type="checkbox" bind:checked={replySyncTls} /> Use secure IMAP</span>
            <small>Leave this on unless your email provider gives different instructions.</small>
          </label>
          <label class="check with-help">
            <span><input name="replySyncAllowSelfSignedCertificate" type="checkbox" bind:checked={replySyncAllowSelfSignedCertificate} /> Trust the local Bridge certificate</span>
            <small>Use only with Proton Bridge on localhost. Certificate verification remains required for remote IMAP servers.</small>
          </label>
          <label>
            Username
            <input name="replySyncUsername" bind:value={replySyncUsername} />
            <span class="help-text">Usually the same email address used for sending.</span>
          </label>
          <label>
            Password
            <input name="replySyncPassword" type="password" placeholder={data.settings.replySyncPasswordConfigured ? 'Configured' : ''} />
            <span class="help-text">Use an app password if your email provider offers one. Leave blank to keep the current saved password.</span>
          </label>
          <label class="check with-help">
            <span><input name="replySyncPollingEnabled" type="checkbox" checked={data.settings.replySyncPollingEnabled} /> Check for replies automatically</span>
            <small>When on, the app checks the inbox while the server is running. Turn it off to sync only when you click the button below.</small>
          </label>
        {:else}
          <input type="hidden" name="replySyncHost" value={replySyncHost} />
          <input type="hidden" name="replySyncPort" value={replySyncPort} />
          {#if replySyncTls}<input type="hidden" name="replySyncTls" value="on" />{/if}
          {#if replySyncAllowSelfSignedCertificate}<input type="hidden" name="replySyncAllowSelfSignedCertificate" value="on" />{/if}
          <input type="hidden" name="replySyncUsername" value={replySyncUsername} />
          <div class="setup-note">
            <p class="help-text">Reply sync is off. Sent email history still records every outbound message, but replies will not be imported automatically.</p>
          </div>
        {/if}
        <div class="button-row">
          <button type="submit">Save reply sync</button>
          {#if replySyncMode === 'imap'}<button class="secondary" type="submit" formaction="?/syncRepliesNow" formnovalidate>Sync replies now</button>{/if}
        </div>
      </form>
    </details>
    {/if}

    {#if sectionMatches('Agent Access', ['ai assistant claude code local tools mcp token confirmation'])}
      <details class="settings-section settings-panel" open={sectionOpen('agent-access')}>
        <summary>Agent Access</summary>
        <form method="POST" action="?/updateAgentAccess" class="panel-form agent-access-form" {@attach enhance()}>
          <div>
            <p class="eyebrow">Local tools</p>
            <h3>Agent access</h3>
          </div>
          <label class="permission-toggle compact">
            <input name="agentEnabled" type="checkbox" checked={data.settings.agentEnabled} />
            <span>
              <strong>Enable AI agent access</strong>
              <small>Let AI assistants like Claude Code operate this app through local tools you have enabled.</small>
            </span>
          </label>
          <p class="help-text">Risky actions like sending email still require an explicit confirmation step.</p>
          <button type="submit">Save agent access</button>
        </form>
      </details>
    {/if}

    {#if sectionMatches('Agent Permissions', ['view edit import prepare schedule send settings confirmation workflow risk'])}
      <details class="settings-section settings-panel wide" open={sectionOpen('agent-permissions')}>
        <summary>Agent Permissions</summary>
        <form method="POST" action="?/updateAgentPermissions" class="panel-form agent-permissions-form" {@attach enhance()}>
          <div>
            <p class="eyebrow">Local tools</p>
            <h3>Choose what agents can do</h3>
            <p class="help-text">These switches gate MCP and agent-tool operations. Email delivery still requires the app confirmation step.</p>
          </div>

          <section class="permission-group" aria-labelledby="agent-record-permissions">
            <div class="permission-group-heading">
              <div>
                <h4 id="agent-record-permissions">Records</h4>
                <p>Read, create, and import app data.</p>
              </div>
              <span class="pill">Data</span>
            </div>
            <div class="permission-list">
              <label class="permission-toggle">
                <input name="viewData" type="checkbox" checked={data.settings.agentPermissions.viewData} />
                <span>
                  <strong>View data</strong>
                  <small>Read dashboards, contacts, classes, templates, and send readiness.</small>
                </span>
              </label>
              <label class="permission-toggle">
                <input name="editRecords" type="checkbox" checked={data.settings.agentPermissions.editRecords} />
                <span>
                  <strong>Draft and edit records</strong>
                  <small>Create or update contacts, classes, enrollments, and templates.</small>
                </span>
              </label>
              <label class="permission-toggle">
                <input name="importData" type="checkbox" checked={data.settings.agentPermissions.importData} />
                <span>
                  <strong>Import roster data</strong>
                  <small>Use CSV or image-assisted roster import tools.</small>
                </span>
              </label>
            </div>
          </section>

          <section class="permission-group" aria-labelledby="agent-email-permissions">
            <div class="permission-group-heading">
              <div>
                <h4 id="agent-email-permissions">Email workflow</h4>
                <p>Prepare, schedule, and send confirmed messages.</p>
              </div>
              <span class="pill warn">Higher risk</span>
            </div>
            <div class="permission-list">
              <label class="permission-toggle">
                <input name="prepareEmail" type="checkbox" checked={data.settings.agentPermissions.prepareEmail} />
                <span>
                  <strong>Let agents prepare emails for my confirmation</strong>
                  <small>Draft direct email or campaign sends for your confirmation.</small>
                </span>
              </label>
              <label class="permission-toggle">
                <input name="scheduleEmail" type="checkbox" checked={data.settings.agentPermissions.scheduleEmail} />
                <span>
                  <strong>Let agents schedule confirmed emails</strong>
                  <small>Create scheduled sends after confirmation.</small>
                </span>
              </label>
              <label class="permission-toggle">
                <input name="sendEmail" type="checkbox" checked={data.settings.agentPermissions.sendEmail} />
                <span>
                  <strong>Send confirmed email</strong>
                  <small>Commit confirmed direct sends or due campaigns.</small>
                </span>
              </label>
            </div>
          </section>

          <section class="permission-group" aria-labelledby="agent-admin-permissions">
            <div class="permission-group-heading">
              <div>
                <h4 id="agent-admin-permissions">Administration</h4>
                <p>Change settings that affect future agent behavior.</p>
              </div>
              <span class="pill warn">Admin</span>
            </div>
            <div class="permission-list">
              <label class="permission-toggle">
                <input name="updateSettings" type="checkbox" checked={data.settings.agentPermissions.updateSettings} />
                <span>
                  <strong>Update selected settings</strong>
                  <small>Change non-secret settings exposed through agent tools.</small>
                </span>
              </label>
              <label class="permission-toggle">
                <input name="manageAgentAccess" type="checkbox" checked={data.settings.agentPermissions.manageAgentAccess} />
                <span>
                  <strong>Manage agent access</strong>
                  <small>Allow agents to change these access controls.</small>
                </span>
              </label>
            </div>
          </section>
          <button type="submit">Save agent permissions</button>
        </form>
      </details>
    {/if}

    {#if sectionMatches('Saved links', ['web address url form medical waiver template email'])}
    <details class="settings-section settings-panel wide" open={sectionOpen('saved-links')}>
      <summary>Saved links</summary>
      <div class="panel-form">
        <p class="help-text">Save a web address once and use it in any email. When it changes, update it here and every unsent email uses the new one.</p>
        {#if data.returnTo}<p><a class="button-link" href={data.returnTo}>Back</a></p>{/if}
        <form method="POST" action="?/createSavedLink" class="inline-edit-form add-row" {@attach enhance(clearAfterAdd)}>
          {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
          <label>New link name<input name="name" placeholder="Medical form" required /></label>
          <label>Web address<input name="url" type="url" placeholder="https://" required /></label>
          <button type="submit">Add link</button>
        </form>
        {#each data.settings.savedLinks as link (link.token)}
          <form method="POST" action="?/updateSavedLink" class="inline-edit-form" {@attach enhance(() => preserveFormState('Saving link...'))}>
            {#if data.returnTo}<input type="hidden" name="returnTo" value={data.returnTo} />{/if}
            <input type="hidden" name="token" value={link.token} />
            <label>Name<input name="name" value={link.name} required /></label>
            <label>Web address<input name="url" type="url" value={link.url} required /></label>
            <div class="button-row">
              <button type="submit">Save</button>
              <button class="danger" type="submit" formaction="?/deleteSavedLink" formnovalidate>Delete</button>
            </div>
          </form>
        {/each}
      </div>
    </details>
    {/if}

    {#if sectionMatches('Vocabulary', ['labels course class student instructor participant workshop terminology'])}
      <details class="settings-section settings-panel wide" open={sectionOpen('vocabulary')}>
        <summary>Vocabulary</summary>
        <form method="POST" action="?/updateVocabulary" class="panel-form" {@attach enhance()}>
          <div class="split">
            <label>Course type label<input name="courseTypeLabel" value={data.settings.vocabulary.courseTypeLabel} /></label>
            <label>Course types label<input name="courseTypePluralLabel" value={data.settings.vocabulary.courseTypePluralLabel} /></label>
          </div>
          <div class="split">
            <label>Class session label<input name="classSessionLabel" value={data.settings.vocabulary.classSessionLabel} /></label>
            <label>Class sessions label<input name="classSessionPluralLabel" value={data.settings.vocabulary.classSessionPluralLabel} /></label>
          </div>
          <div class="split">
            <label>Student label<input name="studentLabel" value={data.settings.vocabulary.studentLabel} /></label>
            <label>Students label<input name="studentPluralLabel" value={data.settings.vocabulary.studentPluralLabel} /></label>
          </div>
          <div class="split">
            <label>Instructor label<input name="instructorLabel" value={data.settings.vocabulary.instructorLabel} /></label>
            <label>Instructors label<input name="instructorPluralLabel" value={data.settings.vocabulary.instructorPluralLabel} /></label>
          </div>
          <button type="submit">Save vocabulary</button>
        </form>
      </details>
    {/if}

    {#if sectionMatches('Security', ['change admin password app secret login credentials external sign-on sso google microsoft entra identity'])}
    <details class="settings-section settings-panel wide" open={sectionOpen('security')}>
      <summary>Security</summary>
      <form method="POST" action="?/changePassword" class="panel-form" {@attach enhance()}>
        <div>
          <p class="eyebrow">Password login</p>
          <h3>Local admin password</h3>
          <p class="help-text">Password login stays available even when external sign-on is connected. Use a strong local password for setup, recovery, and settings changes.</p>
        </div>
        <label>
          Current password
          <input name="currentPassword" type="password" autocomplete="current-password" />
          <span class="help-text">Required before replacing the local admin password.</span>
        </label>
        <label>
          New password
          <input name="password" type="password" minlength="10" />
          <span class="help-text">Protects the app and student contact details. Use at least 10 characters.</span>
        </label>
        <button type="submit">Update password</button>
      </form>

      <form method="POST" action="?/saveExternalSignOnProvider" class="panel-form external-sign-on-form" {@attach enhance()}>
        <div class="panel-title-row">
          <div>
            <p class="eyebrow">External sign-on</p>
            <h3>Google or Microsoft Entra ID</h3>
            <p class="help-text">External sign-on is optional. Connect one provider account to let this single-user app accept that account at login.</p>
          </div>
          {#if data.externalSignOn.enabled}<span class="pill good">Linked</span>{/if}
        </div>

        {#if data.externalSignOnLinked}
          <p class="success">External sign-on is connected. Password login remains available.</p>
        {/if}

        {#if data.externalSignOn.enabled}
          <div class="setup-note">
            <p class="help-text">
              Linked to {data.externalSignOn.providerLabel}
              {#if data.externalSignOn.email} as <strong>{data.externalSignOn.email}</strong>{/if}
              {#if data.externalSignOn.name} ({data.externalSignOn.name}){/if}.
            </p>
            {#if data.externalSignOn.linkedAt}<p class="help-text">Connected at {data.externalSignOn.linkedAt}.</p>{/if}
          </div>
        {:else}
          <div class="setup-note">
            <p class="help-text">No external account is linked yet. Save the provider settings, then connect with your current local admin password.</p>
          </div>
        {/if}

        <div class="toggle-grid">
          <label class="check with-help">
            <span><input name="externalSignOnProvider" type="radio" value="google" bind:group={externalSignOnProvider} /> Google</span>
            <small>Use a Google OAuth client with an authorized redirect URI matching this app.</small>
          </label>
          <label class="check with-help">
            <span><input name="externalSignOnProvider" type="radio" value="entra" bind:group={externalSignOnProvider} /> Microsoft Entra ID</span>
            <small>Use a Microsoft Entra app registration for work, school, or Microsoft accounts.</small>
          </label>
        </div>

        <label>
          Redirect URI
          <input value={externalSignOnRedirectUri()} readonly />
          <span class="help-text">Copy this exact address into the provider app registration before connecting.</span>
        </label>

        {#if externalSignOnProvider === 'google'}
          <div class="split">
            <label>
              Google client ID
              <input name="googleClientId" value={data.externalSignOn.googleClientId} />
              <span class="help-text">OAuth client ID from Google Cloud Console.</span>
            </label>
            <label>
              Google client secret
              <input name="googleClientSecret" type="password" placeholder={data.externalSignOn.googleClientSecretConfigured ? 'Configured' : ''} />
              <span class="help-text">Leave blank to keep the current saved secret.</span>
            </label>
          </div>
        {:else}
          <div class="split">
            <label>
              Entra tenant
              <input name="entraTenant" value={data.externalSignOn.entraTenant} placeholder="common" />
              <span class="help-text">Use <code>common</code> for broad Microsoft sign-in, or your tenant ID for one organization.</span>
            </label>
            <label>
              Application ID
              <input name="entraClientId" value={data.externalSignOn.entraClientId} />
              <span class="help-text">Application client ID from Microsoft Entra app registration.</span>
            </label>
          </div>
          <label>
            Entra client secret
            <input name="entraClientSecret" type="password" placeholder={data.externalSignOn.entraClientSecretConfigured ? 'Configured' : ''} />
            <span class="help-text">Leave blank to keep the current saved secret.</span>
          </label>
        {/if}

        <label>
          Current local admin password
          <input name="currentPassword" type="password" autocomplete="current-password" />
          <span class="help-text">Required before saving provider settings or connecting external sign-on.</span>
        </label>

        <div class="button-row">
          <button class="secondary" type="submit">Save provider settings</button>
          <button type="submit" formaction="?/connectExternalSignOn">Connect external sign-on</button>
        </div>
      </form>

      {#if data.externalSignOn.enabled}
        <form method="POST" action="?/removeExternalSignOn" class="panel-form" {@attach enhance()}>
          <div>
            <p class="eyebrow">Linked account</p>
            <h3>Remove external sign-on</h3>
            <p class="help-text">Removing the link stops external account login. Provider client settings are kept so you can reconnect later.</p>
          </div>
          <label>
            Current local admin password
            <input name="currentPassword" type="password" autocomplete="current-password" />
            <span class="help-text">Required before removing the linked account.</span>
          </label>
          <button class="danger" type="submit">Remove external sign-on</button>
        </form>
      {/if}
    </details>
     {/if}

     {#if sectionMatches('Test SMTP', ['send test email smtp accepted provider'])}
     <section class="settings-section settings-panel visible-panel">
       <form method="POST" action="?/testSmtp" class="panel-form" {@attach enhance(() => preserveFormState('Sending test email...'))}>
         <div>
           <p class="eyebrow">SMTP test</p>
           <h3>Test SMTP</h3>
         </div>
         <label>
           Send test to
           <input name="testEmail" type="email" value={data.settings.smtpFrom} required />
           <span class="help-text">Sends a small test message and reports whether the SMTP server accepted it.</span>
         </label>
         <button type="submit" disabled={busyMessage === 'Sending test email...'}>
           {#if busyMessage === 'Sending test email...'}<span class="button-spinner" aria-hidden="true"></span>{/if}
           Send test email
         </button>
       </form>
     </section>
     {/if}
   </div>
 </section>

<style>
  .settings-page {
    display: grid;
    gap: 18px;
  }

  .settings-intro {
    max-width: 780px;
  }

  .settings-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 390px), 1fr));
    gap: 14px;
    align-items: start;
  }

  .settings-search {
    display: grid;
    gap: 8px;
    margin-top: 16px;
    max-width: 520px;
  }

  .settings-section {
    padding: 0;
    overflow: hidden;
  }

  .settings-section > summary {
    cursor: pointer;
    font-weight: 800;
    list-style-position: inside;
    padding: 18px 18px 16px;
  }

  .settings-section > summary:hover {
    background: rgba(37, 99, 235, 0.06);
  }

  .settings-section > .panel-form {
    border: 0;
    box-shadow: none;
    padding-top: 0;
  }

  .settings-panel.wide {
    grid-column: 1 / -1;
  }

  .panel-title-row {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
  }

  .agent-access-form,
  .agent-permissions-form {
    gap: 12px;
  }

  .permission-group {
    display: grid;
    gap: 10px;
    border: 1px solid var(--border-soft);
    border-radius: 8px;
    background: var(--surface-muted);
    padding: 12px;
  }

  .permission-group-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
  }

  .permission-group-heading h4 {
    margin: 0 0 2px;
    color: var(--heading);
    font-size: 0.95rem;
  }

  .permission-group-heading p {
    margin: 0;
    color: var(--text-subtle);
    font-size: 0.8rem;
    line-height: 1.35;
  }

  .permission-group-heading .pill {
    justify-self: start;
    white-space: nowrap;
  }

  .permission-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
    gap: 8px;
  }

  .permission-toggle {
    min-height: 92px;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: start;
    gap: 10px;
    border: 1px solid var(--border-soft);
    border-radius: 8px;
    background: var(--surface);
    padding: 11px;
    color: var(--text);
  }

  .permission-toggle.compact {
    min-height: 0;
  }

  .permission-toggle input {
    width: auto;
    margin-top: 2px;
  }

  .permission-toggle span {
    min-width: 0;
    display: grid;
    gap: 4px;
  }

  .permission-toggle strong {
    color: var(--heading);
    font-size: 0.9rem;
    line-height: 1.2;
  }

  .permission-toggle small {
    color: var(--text-subtle);
    font-size: 0.78rem;
    font-weight: 500;
    line-height: 1.35;
  }

  .app-data-block {
    display: grid;
    gap: 10px;
    padding-top: 8px;
  }

  .app-data-list {
    display: grid;
    gap: 10px;
  }

  .inline-edit-form {
    display: grid;
    grid-template-columns: minmax(180px, 1fr) minmax(220px, 2fr) auto;
    gap: 10px;
    align-items: end;
    padding: 12px;
    border: 1px solid rgba(15, 23, 42, 0.1);
    border-radius: 8px;
    background: rgba(248, 250, 252, 0.72);
  }

  .inline-edit-form.compact-row {
    grid-template-columns: 1fr auto;
  }

  .inline-edit-form.add-row {
    border-style: dashed;
  }

  @media (max-width: 720px) {
    .split {
      grid-template-columns: 1fr;
    }

    .inline-edit-form,
    .inline-edit-form.compact-row {
      grid-template-columns: 1fr;
    }

    .permission-group-heading {
      display: grid;
    }
  }
</style>
