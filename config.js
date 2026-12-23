// Fill this in to turn on Google sign-in and sync (see README.md / 设置步骤.md).
// Left empty, the app works without an account and keeps everything in this browser.
// These values only say which project to talk to. They are not passwords:
// firestore.rules decides who can read what. Never put a "client secret" here.
window.projectLogConfig = {
  firebase: {
    apiKey: "AIzaSyBx8Rg9Va7dDRgd0FqTffQ-2I81vs5CT24",
    authDomain: "personal-project-tracker-8e6bd.firebaseapp.com",
    projectId: "personal-project-tracker-8e6bd",
    appId: "1:255156874548:web:a13fe14e6e884ee0014961",
  },
  // Needed for the app on an iPhone home screen. Ends in .apps.googleusercontent.com
  googleClientId: "255156874548-629bu3or414ck1nhok0lv7csl4kdpb6p.apps.googleusercontent.com",
};
