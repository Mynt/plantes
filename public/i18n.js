const STORAGE_KEY = "lang";

const dict = {
  ca: {
    // generic
    back: "Enrere", cancel: "Cancel·la", confirm: "Confirma", close: "Tanca", save: "Desa", saved: "Desat",
    create: "Crea", edit: "Edita", delete: "Esborra", disable: "Desactiva", enable: "Activa", manage: "Gestiona",
    copy: "Copia", copied: "Copiat", print: "Imprimeix", yes: "Sí", no: "No", view: "Veure", correct: "Corregeix",
    name: "Nom", email: "Correu electrònic", password: "Contrasenya", enter: "Entra", logout: "Surt",
    status: "Estat", active: "Actiu", inactive: "Inactiu", role: "Rol", lastAccess: "Últim accés",
    nothingYet: "Encara no hi ha res.", title: "Títol", notes: "Observacions", habitat: "Lloc o hàbitat",
    privacyLink: "Política de privacitat",
    // auth / portal
    studentAccess: "Accés de l'alumnat", studentAccessHelp: "Escriu el codi personal que t'ha donat el professorat.",
    accessCode: "Codi d'accés", staffAccess: "Accés del professorat i administració",
    mustChangePassword: "Has de canviar la contrasenya temporal abans de continuar.",
    changePassword: "Canvia la contrasenya", currentPassword: "Contrasenya actual", newPassword: "Contrasenya nova",
    passwordRule: "Mínim 10 caràcters.",
    privacyTitle: "Privacitat i condicions",
    privacyIntro: "Per fer servir l'aplicació has d'acceptar la política de privacitat: només s'hi pugen fotos de plantes, la ubicació és opcional i només hi accedeixen tu i el teu professorat.",
    privacyIntroStudent: "La teva mare, pare o tutor ha d'haver autoritzat que participis en aquesta activitat. Puja només fotos de plantes, sense persones. La ubicació és opcional. Si no tens l'autorització, surt i parla amb el teu professorat.",
    understood: "Entesos",
    readPrivacy: "Llegeix la política de privacitat", acceptPrivacy: "L'accepto",
    // titles
    sysTitle: "Administració del sistema", centreTitle: "Administració del centre", teacherTitle: "Professorat",
    studentTitle: "Alumnat", goTeacherPanel: "Anar al panell de professorat", goCentrePanel: "Anar a l'administració del centre",
    // sysadmin
    schools: "Centres", newSchool: "Nou centre", admins: "Admins", schoolAdmins: "Administradors del centre",
    newSchoolAdmin: "Nou administrador del centre", tempPassword: "Contrasenya temporal", resetPassword: "Restableix contrasenya",
    confirmDisableSchool: "Desactivar el centre bloqueja l'accés de tota la seva gent. Vols continuar?",
    confirmResetPassword: "Es generarà una contrasenya temporal nova i es tancaran les sessions obertes. Continuar?",
    secretOnce: "Aquestes dades només es mostren ara. Copia-les o imprimeix-les abans de tancar.",
    // centre
    teachers: "Professorat", groups: "Grups", students: "Alumnes", reports: "Informes", roleTeacher: "Professor/a",
    roleSchoolAdmin: "Administrador/a de dades", groupName: "Nom del grup", course: "Curs", coursePlaceholder: "p. ex. 1r ESO",
    group: "Grup", student: "Alumne", confirmDeleteGroup: "S'esborrarà el grup (no els alumnes). Continuar?",
    needGroupFirst: "Primer cal crear un grup.", addStudents: "Afegeix alumnes",
    addStudentsHelp: "Un àlies o nom de pila per línia. No facis servir el nom complet. Cada alumne rebrà un codi d'accés personal.",
    alias: "Àlies / nom", studentNamesPlaceholder: "Anna\nPau\nMarta", newStudentCodes: "Codis d'accés",
    newCode: "Codi nou", noStudents: "No hi ha alumnes.",
    confirmResetCode: "El codi actual deixarà de funcionar i se'n generarà un de nou. Continuar?",
    confirmDeleteStudent: "S'esborrarà {name} i totes les seves entregues i fotografies. No es pot desfer. Continuar?",
    // lists
    lists: "Llistats", list: "Llistat", newList: "Nou llistat", listTitle: "Títol del llistat", listDescription: "Text explicatiu per a l'alumnat",
    listDescriptionPlaceholder: "Què han d'observar, on, fins quan…", plantNamesOnePerLine: "Plantes a identificar (una per línia)",
    plantNamesPlaceholder: "Romaní\nFarigola\nLlavanda", assignGroups: "Grups que el veuran", noLists: "Encara no hi ha cap llistat.",
    listSummary: "{plants} plantes · {completed} completats de {total} entregats", noGroupsAssigned: "Sense grups assignats",
    published: "Publicat", draft: "Esborrany", photosRevealed: "Fotos correctes visibles", photosHidden: "Fotos correctes amagades",
    publish: "Publica", unpublish: "Deixa de publicar", revealPhotos: "Mostra les fotos correctes", hidePhotos: "Amaga les fotos correctes",
    referencePhotos: "Fotos de referència", addPhotos: "Afegeix fotos", results: "Resultats",
    referencePhotosHelp: "L'alumnat només les veurà quan les mostris i hagi entregat totes les plantes del llistat.",
    confirmDeleteList: "S'esborrarà el llistat i les seves fotos de referència. Continuar?",
    // review
    review: "Correcció", allGroups: "Tots els grups", allLists: "Tots els llistats", anyStatus: "Qualsevol estat",
    delivery: "Entrega", sentOn: "Enviat", grade: "Nota", noSubmissionsYet: "Encara no hi ha entregues.",
    freeSubmission: "Observació lliure", noLocation: "Sense ubicació", openMap: "Google Maps", openAppleMaps: "Mapes d'Apple",
    reviewStatus: "Valoració", correctName: "Nom correcte", comment: "Comentari", noName: "(sense nom)", complete: "completa",
    overallGrade: "Nota global (0–10)", gradeAutoHelp: "Si la deixes buida es calcula amb les valoracions de cada planta.",
    generalComment: "Comentari general", saveAndPublish: "Desa i publica el resultat", resultPublished: "Resultat publicat",
    reopen: "Reobre", confirmReopen: "L'alumne podrà tornar a editar l'entrega. Continuar?",
    review_pending: "Pendent", review_correct: "Correcta", review_partial: "Parcial", review_incorrect: "Incorrecta",
    submission_todo: "Per fer", submission_none: "Sense entregar", submission_draft: "Esborrany",
    submission_submitted: "Enviat", submission_graded: "Corregit",
    geo_gps: "GPS", geo_exif: "de la foto", geo_manual: "manual",
    // reports
    report: "Informe", reportSchool: "Centre (per grups)", reportGroup: "Grup (per alumnes)", reportStudent: "Alumne (per entregues)",
    downloadCsv: "Descarrega CSV", groupAverage: "Nota mitjana del grup", avgGrade: "Nota mitjana", graded: "Corregits",
    // student
    myLists: "Els meus llistats", noListsForYou: "Encara no tens cap llistat assignat.", freeObservations: "Observacions lliures",
    newFreeObservation: "+ Nova observació", plantsCount: "{n} plantes", titlePlaceholder: "Títol (opcional)",
    sentCanEdit: "Ja has enviat aquesta entrega. Pots modificar-la fins que el professorat la corregeixi.",
    draftHelp: "Omple cada planta amb el nom, les fotos i, si vols, la ubicació. Es desa sol.",
    addPlant: "+ Afegeix planta", plantName: "Nom de la planta", yourIdentification: "La teva identificació",
    saveDraft: "Desa", send: "Envia", sentTitle: "Entrega enviada",
    sentComplete: "Entrega completa enviada. Quan el professorat la corregeixi, ho veuràs aquí.",
    sentIncomplete: "Entrega enviada, però falten plantes per omplir (nom i almenys una foto). Pots tornar-hi i completar-la.",
    yourGrade: "La teva nota", removePlant: "Treu aquesta planta", confirmDeletePlant: "Vols treure aquesta planta i les seves fotos?",
    confirmDeletePhoto: "Vols esborrar aquesta foto?", correctPhotos: "Fotos correctes", uploading: "Pujant la foto…",
    takePhoto: "Fes una foto", chooseGallery: "Galeria o fitxers",
    permissionsHelpTitle: "No et deixa fer fotos o triar-ne?",
    permissionsHelp: "El mòbil et demanarà permís per usar la càmera. Si el denegues, fes servir «Galeria o fitxers» i tria una foto que ja tinguis. Pots canviar els permisos a la configuració del navegador.",
    useMyLocation: "Usa la meva ubicació", enterLocation: "Escriu la ubicació", removeLocation: "Treu la ubicació",
    noLocationYet: "Sense ubicació (opcional).",
    coordinatesPlaceholder: "41.0642, 1.0551  o  enllaç de Google Maps / Mapes",
    manualLocationHelp: "A Google Maps o a Mapes de l'iPhone, mantén premut el punt on has vist la planta i copia les coordenades o l'enllaç. Els enllaços curts (maps.app.goo.gl) no serveixen: copia les coordenades.",
    coordinatesInvalid: "No he pogut llegir unes coordenades vàlides.",
    locationConsentTitle: "Vols desar la ubicació?",
    locationConsentText: "L'aplicació pot desar on has fet la foto fent servir el GPS del mòbil. És opcional: només la veuran tu i el teu professorat, i pots esborrar-la. Si dius que no, podràs escriure-la a mà.",
    gpsDenied: "No has donat permís de ubicació al navegador.", gpsFailed: "No he pogut obtenir la ubicació. Prova-ho a l'aire lliure o escriu-la a mà.",
    // report columns
    col_student: "Alumne", col_lists_assigned: "Llistats assignats", col_lists_submitted: "Llistats entregats", col_graded: "Corregits", col_avg_grade: "Nota mitjana", col_plants_correct: "Correctes", col_plants_partial: "Parcials", col_plants_incorrect: "Incorrectes", col_entrega: "Entrega", col_status: "Estat", col_grade: "Nota", col_correctes: "Plantes correctes", col_plantes: "Plantes", col_submitted_at: "Data d'entrega", col_incorrectes: "Incorrectes", col_grup: "Grup", col_curs: "Curs", col_alumnes: "Alumnes", col_corregits: "Entregues corregides", col_nota_mitjana: "Nota mitjana", col_encert: "% encert",
    photoStorage: "Emmagatzematge de fotos", photoStorageHelp: "Mentre no hi ha R2, les fotos es guarden a la base de dades. Quan R2 estigui actiu, mou-les-hi des d'aquí.", movePhotosToR2: "Mou les fotos a R2", photosRemaining: "Fotos pendents: {n}", err_r2_not_bound: "R2 encara no està actiu en aquest desplegament.",
    locationAllowed: "Ubicació autoritzada", locationNotAllowed: "Ubicació no activada: falta l'autorització de la família.",
    confirmRevokeLocation: "Es retirarà l'autorització de {name} i s'esborraran les ubicacions ja desades. Continuar?",
    // errors
    err_server_error: "Ha fallat alguna cosa. Torna-ho a provar.", err_invalid_credentials: "Credencials incorrectes.",
    err_too_many_attempts: "Massa intents. Espera uns minuts.", err_forbidden: "No tens permís per fer això.",
    err_unauthenticated: "Cal iniciar la sessió.", err_csrf: "Sol·licitud no vàlida.", err_password_too_short: "La contrasenya és massa curta.",
    err_email_taken: "Aquest correu ja està en ús.", err_bad_request: "Dades no vàlides.", err_not_found: "No s'ha trobat.",
    err_locked: "Aquesta entrega ja està corregida i no es pot modificar.", err_plant_in_use: "No es pot treure una planta que ja tenen entregada.",
    err_list_in_use: "El llistat té entregues i no es pot esborrar. Deixa de publicar-lo.",
    err_cannot_disable_self: "No pots desactivar-te a tu mateix.", err_cannot_demote_self: "No et pots treure el rol d'administrador.",
    err_not_submitted: "L'entrega encara no s'ha enviat.", err_storage_unavailable: "L'emmagatzematge de fotos encara no està actiu.",
    err_too_many_photos: "Màxim 6 fotos per planta.", err_too_large: "La foto és massa gran.", err_bad_type: "Format de foto no admès.",
    err_nothing_to_submit: "Omple almenys una planta amb nom i una foto.", err_list_submission: "Aquest llistat té plantes fixes.",
    err_must_change_password: "Cal canviar la contrasenya.", err_already_initialised: "El sistema ja està configurat.",
  },
  es: {
    back: "Atrás", cancel: "Cancelar", confirm: "Confirmar", close: "Cerrar", save: "Guardar", saved: "Guardado",
    create: "Crear", edit: "Editar", delete: "Borrar", disable: "Desactivar", enable: "Activar", manage: "Gestionar",
    copy: "Copiar", copied: "Copiado", print: "Imprimir", yes: "Sí", no: "No", view: "Ver", correct: "Corregir",
    name: "Nombre", email: "Correo electrónico", password: "Contraseña", enter: "Entrar", logout: "Salir",
    status: "Estado", active: "Activo", inactive: "Inactivo", role: "Rol", lastAccess: "Último acceso",
    nothingYet: "Todavía no hay nada.", title: "Título", notes: "Observaciones", habitat: "Lugar o hábitat",
    privacyLink: "Política de privacidad",
    studentAccess: "Acceso del alumnado", studentAccessHelp: "Escribe el código personal que te ha dado el profesorado.",
    accessCode: "Código de acceso", staffAccess: "Acceso del profesorado y administración",
    mustChangePassword: "Debes cambiar la contraseña temporal antes de continuar.",
    changePassword: "Cambiar la contraseña", currentPassword: "Contraseña actual", newPassword: "Contraseña nueva",
    passwordRule: "Mínimo 10 caracteres.",
    privacyTitle: "Privacidad y condiciones",
    privacyIntro: "Para usar la aplicación debes aceptar la política de privacidad: solo se suben fotos de plantas, la ubicación es opcional y solo acceden tú y tu profesorado.",
    privacyIntroStudent: "Tu madre, padre o tutor debe haber autorizado que participes en esta actividad. Sube solo fotos de plantas, sin personas. La ubicación es opcional. Si no tienes la autorización, sal y habla con tu profesorado.",
    understood: "Entendido",
    readPrivacy: "Leer la política de privacidad", acceptPrivacy: "La acepto",
    sysTitle: "Administración del sistema", centreTitle: "Administración del centro", teacherTitle: "Profesorado",
    studentTitle: "Alumnado", goTeacherPanel: "Ir al panel del profesorado", goCentrePanel: "Ir a la administración del centro",
    schools: "Centros", newSchool: "Nuevo centro", admins: "Admins", schoolAdmins: "Administradores del centro",
    newSchoolAdmin: "Nuevo administrador del centro", tempPassword: "Contraseña temporal", resetPassword: "Restablecer contraseña",
    confirmDisableSchool: "Desactivar el centro bloquea el acceso de toda su gente. ¿Continuar?",
    confirmResetPassword: "Se generará una contraseña temporal nueva y se cerrarán las sesiones abiertas. ¿Continuar?",
    secretOnce: "Estos datos solo se muestran ahora. Cópialos o imprímelos antes de cerrar.",
    teachers: "Profesorado", groups: "Grupos", students: "Alumnos", reports: "Informes", roleTeacher: "Profesor/a",
    roleSchoolAdmin: "Administrador/a de datos", groupName: "Nombre del grupo", course: "Curso", coursePlaceholder: "p. ej. 1º ESO",
    group: "Grupo", student: "Alumno", confirmDeleteGroup: "Se borrará el grupo (no los alumnos). ¿Continuar?",
    needGroupFirst: "Primero hay que crear un grupo.", addStudents: "Añadir alumnos",
    addStudentsHelp: "Un alias o nombre de pila por línea. No uses el nombre completo. Cada alumno recibirá un código de acceso personal.",
    alias: "Alias / nombre", studentNamesPlaceholder: "Ana\nPablo\nMarta", newStudentCodes: "Códigos de acceso",
    newCode: "Código nuevo", noStudents: "No hay alumnos.",
    confirmResetCode: "El código actual dejará de funcionar y se generará uno nuevo. ¿Continuar?",
    confirmDeleteStudent: "Se borrará a {name} y todas sus entregas y fotografías. No se puede deshacer. ¿Continuar?",
    lists: "Listados", list: "Listado", newList: "Nuevo listado", listTitle: "Título del listado", listDescription: "Texto explicativo para el alumnado",
    listDescriptionPlaceholder: "Qué deben observar, dónde, hasta cuándo…", plantNamesOnePerLine: "Plantas a identificar (una por línea)",
    plantNamesPlaceholder: "Romero\nTomillo\nLavanda", assignGroups: "Grupos que lo verán", noLists: "Todavía no hay ningún listado.",
    listSummary: "{plants} plantas · {completed} completados de {total} entregados", noGroupsAssigned: "Sin grupos asignados",
    published: "Publicado", draft: "Borrador", photosRevealed: "Fotos correctas visibles", photosHidden: "Fotos correctas ocultas",
    publish: "Publicar", unpublish: "Dejar de publicar", revealPhotos: "Mostrar las fotos correctas", hidePhotos: "Ocultar las fotos correctas",
    referencePhotos: "Fotos de referencia", addPhotos: "Añadir fotos", results: "Resultados",
    referencePhotosHelp: "El alumnado solo las verá cuando las muestres y haya entregado todas las plantas del listado.",
    confirmDeleteList: "Se borrará el listado y sus fotos de referencia. ¿Continuar?",
    review: "Corrección", allGroups: "Todos los grupos", allLists: "Todos los listados", anyStatus: "Cualquier estado",
    delivery: "Entrega", sentOn: "Enviado", grade: "Nota", noSubmissionsYet: "Todavía no hay entregas.",
    freeSubmission: "Observación libre", noLocation: "Sin ubicación", openMap: "Google Maps", openAppleMaps: "Mapas de Apple",
    reviewStatus: "Valoración", correctName: "Nombre correcto", comment: "Comentario", noName: "(sin nombre)", complete: "completa",
    overallGrade: "Nota global (0–10)", gradeAutoHelp: "Si la dejas vacía se calcula con las valoraciones de cada planta.",
    generalComment: "Comentario general", saveAndPublish: "Guardar y publicar el resultado", resultPublished: "Resultado publicado",
    reopen: "Reabrir", confirmReopen: "El alumno podrá volver a editar la entrega. ¿Continuar?",
    review_pending: "Pendiente", review_correct: "Correcta", review_partial: "Parcial", review_incorrect: "Incorrecta",
    submission_todo: "Por hacer", submission_none: "Sin entregar", submission_draft: "Borrador",
    submission_submitted: "Enviado", submission_graded: "Corregido",
    geo_gps: "GPS", geo_exif: "de la foto", geo_manual: "manual",
    report: "Informe", reportSchool: "Centro (por grupos)", reportGroup: "Grupo (por alumnos)", reportStudent: "Alumno (por entregas)",
    downloadCsv: "Descargar CSV", groupAverage: "Nota media del grupo", avgGrade: "Nota media", graded: "Corregidos",
    myLists: "Mis listados", noListsForYou: "Todavía no tienes ningún listado asignado.", freeObservations: "Observaciones libres",
    newFreeObservation: "+ Nueva observación", plantsCount: "{n} plantas", titlePlaceholder: "Título (opcional)",
    sentCanEdit: "Ya has enviado esta entrega. Puedes modificarla hasta que el profesorado la corrija.",
    draftHelp: "Rellena cada planta con el nombre, las fotos y, si quieres, la ubicación. Se guarda sola.",
    addPlant: "+ Añadir planta", plantName: "Nombre de la planta", yourIdentification: "Tu identificación",
    saveDraft: "Guardar", send: "Enviar", sentTitle: "Entrega enviada",
    sentComplete: "Entrega completa enviada. Cuando el profesorado la corrija, lo verás aquí.",
    sentIncomplete: "Entrega enviada, pero faltan plantas por rellenar (nombre y al menos una foto). Puedes volver y completarla.",
    yourGrade: "Tu nota", removePlant: "Quitar esta planta", confirmDeletePlant: "¿Quitar esta planta y sus fotos?",
    confirmDeletePhoto: "¿Borrar esta foto?", correctPhotos: "Fotos correctas", uploading: "Subiendo la foto…",
    takePhoto: "Hacer una foto", chooseGallery: "Galería o archivos",
    permissionsHelpTitle: "¿No te deja hacer fotos o elegirlas?",
    permissionsHelp: "El móvil te pedirá permiso para usar la cámara. Si lo deniegas, usa «Galería o archivos» y elige una foto que ya tengas. Puedes cambiar los permisos en la configuración del navegador.",
    useMyLocation: "Usar mi ubicación", enterLocation: "Escribir la ubicación", removeLocation: "Quitar la ubicación",
    noLocationYet: "Sin ubicación (opcional).",
    coordinatesPlaceholder: "41.0642, 1.0551  o  enlace de Google Maps / Mapas",
    manualLocationHelp: "En Google Maps o en Mapas del iPhone, mantén pulsado el punto donde viste la planta y copia las coordenadas o el enlace. Los enlaces cortos (maps.app.goo.gl) no sirven: copia las coordenadas.",
    coordinatesInvalid: "No he podido leer unas coordenadas válidas.",
    locationConsentTitle: "¿Quieres guardar la ubicación?",
    locationConsentText: "La aplicación puede guardar dónde has hecho la foto usando el GPS del móvil. Es opcional: solo la verán tú y tu profesorado, y puedes borrarla. Si dices que no, podrás escribirla a mano.",
    gpsDenied: "No has dado permiso de ubicación al navegador.", gpsFailed: "No he podido obtener la ubicación. Prueba al aire libre o escríbela a mano.",
    col_student: "Alumno", col_lists_assigned: "Listados asignados", col_lists_submitted: "Listados entregados", col_graded: "Corregidos", col_avg_grade: "Nota media", col_plants_correct: "Correctas", col_plants_partial: "Parciales", col_plants_incorrect: "Incorrectas", col_entrega: "Entrega", col_status: "Estado", col_grade: "Nota", col_correctes: "Plantas correctas", col_plantes: "Plantas", col_submitted_at: "Fecha de entrega", col_incorrectes: "Incorrectas", col_grup: "Grupo", col_curs: "Curso", col_alumnes: "Alumnos", col_corregits: "Entregas corregidas", col_nota_mitjana: "Nota media", col_encert: "% acierto",
    photoStorage: "Almacenamiento de fotos", photoStorageHelp: "Mientras no haya R2, las fotos se guardan en la base de datos. Cuando R2 esté activo, muévelas desde aquí.", movePhotosToR2: "Mover las fotos a R2", photosRemaining: "Fotos pendientes: {n}", err_r2_not_bound: "R2 todavía no está activo en este despliegue.",
    locationAllowed: "Ubicación autorizada", locationNotAllowed: "Ubicación no activada: falta la autorización de la familia.",
    confirmRevokeLocation: "Se retirará la autorización de {name} y se borrarán las ubicaciones ya guardadas. ¿Continuar?",
    err_server_error: "Algo ha fallado. Vuelve a intentarlo.", err_invalid_credentials: "Credenciales incorrectas.",
    err_too_many_attempts: "Demasiados intentos. Espera unos minutos.", err_forbidden: "No tienes permiso para hacer esto.",
    err_unauthenticated: "Hay que iniciar sesión.", err_csrf: "Solicitud no válida.", err_password_too_short: "La contraseña es demasiado corta.",
    err_email_taken: "Este correo ya está en uso.", err_bad_request: "Datos no válidos.", err_not_found: "No se ha encontrado.",
    err_locked: "Esta entrega ya está corregida y no se puede modificar.", err_plant_in_use: "No se puede quitar una planta que ya tienen entregada.",
    err_list_in_use: "El listado tiene entregas y no se puede borrar. Deja de publicarlo.",
    err_cannot_disable_self: "No puedes desactivarte a ti mismo.", err_cannot_demote_self: "No puedes quitarte el rol de administrador.",
    err_not_submitted: "La entrega todavía no se ha enviado.", err_storage_unavailable: "El almacenamiento de fotos todavía no está activo.",
    err_too_many_photos: "Máximo 6 fotos por planta.", err_too_large: "La foto es demasiado grande.", err_bad_type: "Formato de foto no admitido.",
    err_nothing_to_submit: "Rellena al menos una planta con nombre y una foto.", err_list_submission: "Este listado tiene plantas fijas.",
    err_must_change_password: "Hay que cambiar la contraseña.", err_already_initialised: "El sistema ya está configurado.",
  },
};

function detectLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "es" || saved === "ca") return saved;
  } catch {
    // localStorage no disponible: seguimos con la detección del navegador
  }
  const nav = (typeof navigator !== "undefined" ? navigator.language || "" : "").toLowerCase();
  return nav.startsWith("ca") ? "ca" : "es";
}

let currentLang = detectLang();

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    // localStorage no disponible: el idioma solo dura la visita actual
  }
  applyTranslations();
  window.dispatchEvent(new CustomEvent("langchange", { detail: { lang } }));
}

export function hasKey(key) {
  return key in dict[currentLang] || key in dict.ca;
}

export function t(key, vars) {
  let str = dict[currentLang]?.[key] ?? dict.ca[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      str = str.replaceAll(`{${name}}`, value);
    }
  }
  return str;
}

export function applyTranslations() {
  document.documentElement.lang = currentLang;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    el.textContent = t(el.getAttribute("data-i18n"));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
  });
  document.querySelectorAll(".lang-switch button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === currentLang);
  });
}

export function renderLangSwitcher(container) {
  container.className = "lang-switch";
  container.innerHTML = "";
  for (const lang of ["ca", "es"]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = lang.toUpperCase();
    btn.dataset.lang = lang;
    btn.addEventListener("click", () => setLang(lang));
    container.appendChild(btn);
  }
  applyTranslations();
}

export const _dict = dict;
