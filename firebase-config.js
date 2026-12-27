<script type="module">
  // Import the functions you need from the SDKs you need
  import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
  import { getAnalytics } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-analytics.js";
  // TODO: Add SDKs for Firebase products that you want to use
  // https://firebase.google.com/docs/web/setup#available-libraries

  // Your web app's Firebase configuration
  // For Firebase JS SDK v7.20.0 and later, measurementId is optional
  const firebaseConfig = {
    apiKey: "AIzaSyB38ZPyI4Csl_Pp03qQFf3pHfQPsRVB_9o",
    authDomain: "kpop-ranking-9c860.firebaseapp.com",
    projectId: "kpop-ranking-9c860",
    storageBucket: "kpop-ranking-9c860.firebasestorage.app",
    messagingSenderId: "125833330280",
    appId: "1:125833330280:web:0acf24979f24cae37fc5dd",
    measurementId: "G-3MHGBMRNRV"
  };

  // Initialize Firebase
  const app = initializeApp(firebaseConfig);
  const analytics = getAnalytics(app);
</script>