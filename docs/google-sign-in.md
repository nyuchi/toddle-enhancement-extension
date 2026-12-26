# Google sign-in for Google Classroom

The Classroom adapter reads Google Classroom through Google's API with the
teacher's own Google sign-in (`chrome.identity.getAuthToken`). Until
`manifest.json` has an `oauth2` block with a Google sign-in client, every
Classroom button says "Google Classroom sign-in isn't set up in this
version yet." These are the owner's steps to set that client up, checked
against Google's and Chrome's documentation on 26 December 2026:

- [OAuth 2.0: authenticate users with Google](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth) (Chrome)
- [Configure the OAuth consent screen and choose scopes](https://developers.google.com/workspace/guides/configure-oauth-consent) (Google Workspace)
- [Choose Google Classroom API scopes](https://developers.google.com/workspace/classroom/guides/auth) (Classroom)

## 1. A Google Cloud project

1. In the [Google Cloud console](https://console.cloud.google.com/), create
   a project under Nyuchi (or pick the one that will own it).
2. In **APIs & Services > Library**, enable the **Google Classroom API**
   and the **Google Sheets API** (attendance, from 0.39.7).

## 2. The consent screen (Google Auth platform)

1. Open **Google Auth platform > Branding**. If it says it is not
   configured yet, click **Get started**.
2. **App name**: the extension's name. **User support email**: an address
   teachers can write to.
3. **Audience**: **External** (teachers at other schools sign in with their
   own school accounts). Leave the app in **Testing** for the live test.
4. **Contact information**: an address Google can reach about the project.
5. Agree to the Google API Services User Data Policy, then **Create**.
6. **Audience > Test users > Add users**: the Google accounts that will try
   it, the owner's first. Only test users can sign in while the app is in
   Testing, and they see Google's "unverified app" warning, which is
   expected.
7. **Data Access > Add or remove scopes**: add exactly these four (three
   read-only, and one for the extension's own files), and save:
   - `https://www.googleapis.com/auth/classroom.courses.readonly`: the
     teacher's classes.
   - `https://www.googleapis.com/auth/classroom.rosters.readonly`: each
     class's students and teachers.
   - `https://www.googleapis.com/auth/classroom.coursework.students.readonly`:
     coursework and returned grades, for the grades export (0.39.4). The
     extension asks for it on a teacher's first export only.
   - `https://www.googleapis.com/auth/drive.file`: attendance (0.39.7), the
     one Google Sheet per class that the extension makes in the teacher's
     Drive. It reaches only files the extension creates, and the extension
     asks for it on a teacher's first Save only. Google lists it as
     non-sensitive, needing only basic verification
     ([Sheets API scopes](https://developers.google.com/workspace/sheets/api/scopes)),
     so it adds nothing to what the three Classroom scopes already need.

   The Data Access page shows whether Google counts each as sensitive.
   Sensitive scopes need Google's app verification before the app leaves
   Testing; that is the step before 0.40.0 reaches teachers outside the
   test-user list.

## 3. The client

1. **Google Auth platform > Clients > Create client**.
2. **Application type**: **Chrome Extension**.
3. **Name**: anything that names it, such as "Toddle Enhancement Extension".
4. **Item ID**: the Chrome Web Store item id,
   `ofliokikjmkkdkinbdnadbjjdmkjdjfi`. The client only works for an
   extension with this id.
5. **Create**, then copy the client id (it ends in
   `.apps.googleusercontent.com`). A client id is not a secret: it ships
   inside every copy of the extension.

## 4. A test build with the store's id

A copy loaded unpacked from `chrome://extensions` gets an id from its
folder, not the store's, so Google refuses its sign-in. To give a test
build the store's id:

1. In the Chrome Web Store developer dashboard, open the item's
   **Package** tab and click **View public key**.
2. Copy the text between `-----BEGIN PUBLIC KEY-----` and
   `-----END PUBLIC KEY-----` and join it into one line.
3. In the unzipped test build, add it to `manifest.json` as `"key"`.
4. Load that folder unpacked and check that its id on
   `chrome://extensions` is `ofliokikjmkkdkinbdnadbjjdmkjdjfi`. Turn off
   the store copy first, since both have the same id.

Keep the key out of the repository's `manifest.json`: it is only for a
copy on the owner's own computer.

## 5. Into the extension

Send the client id. A patch adds it to `manifest.json`:

```json
"oauth2": {
  "client_id": "<the client id>.apps.googleusercontent.com",
  "scopes": [
    "https://www.googleapis.com/auth/classroom.courses.readonly",
    "https://www.googleapis.com/auth/classroom.rosters.readonly"
  ]
}
```

The grades scope and the Drive scope are asked for when they are needed
(`GRADE_SCOPES` in `src/background/classroom.ts`, `ATTENDANCE_SCOPES` in
`src/background/attendance.ts`), so the manifest lists only the two the
class list needs.

## 6. The live test

With that patch's test build loaded as in step 4, on a test user's
account:

1. Turn on Google Classroom in **Settings > General > Learning platforms**
   and allow classroom.google.com when Chrome asks.
2. On a class the account teaches: **Class list** asks Google to sign in,
   then opens the sidebar on the class's students.
3. **Export Excel** and **CSV**: Google asks once more, for grades, then
   saves the class's returned grades.
4. **Take attendance**: mark a student Late and one Absent, then **Save
   to Google Sheets**. Google asks once more, for the files the extension
   makes in Drive. **Open the sheet** shows a new spreadsheet,
   "Attendance: " and the class's name, in the account's Drive, with a row
   per student. Save again: the rows go under the first ones, in the same
   sheet.
5. On Classroom's home page: **My classes** lists the account's classes.
6. A school Google Workspace account may be blocked by its admin until the
   admin allows the app (Admin console, Security, API controls). A
   personal Google account with a Classroom class of its own avoids that
   for a first test.
