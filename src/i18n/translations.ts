import { en } from './messages';

// Each row supplies all five additional languages. Placeholders remain named.
const rows = `
common.language|Langue|Lingua|Sprache|Idioma|言語
common.close|Fermer|Chiudi|Schließen|Cerrar|閉じる
common.retry|Réessayer|Riprova|Erneut versuchen|Reintentar|再試行
common.home|Accueil|Home|Startseite|Inicio|ホーム
common.back|Retour|Indietro|Zurück|Volver|戻る
common.videos|Vidéos|Video|Videos|Vídeos|動画
common.images|Images|Immagini|Bilder|Imágenes|画像
common.video|VIDÉO|VIDEO|VIDEO|VÍDEO|動画
common.image|IMAGE|IMMAGINE|BILD|IMAGEN|画像
common.demo|DÉMO|DEMO|DEMO|DEMO|デモ
common.loading|Chargement…|Caricamento…|Wird geladen…|Cargando…|読み込み中…
common.previous|Page précédente|Pagina precedente|Vorherige Seite|Página anterior|前のページ
common.next|Page suivante|Pagina successiva|Nächste Seite|Página siguiente|次のページ
common.refresh|Actualiser les médias|Aggiorna i contenuti|Medien aktualisieren|Actualizar recursos|素材を更新
common.logout|Se déconnecter|Esci|Abmelden|Cerrar sesión|ログアウト
common.clearSearch|Effacer la recherche|Cancella ricerca|Suche löschen|Borrar búsqueda|検索をクリア
common.searchAssets|Rechercher des médias|Cerca contenuti|Medien suchen|Buscar recursos|素材を検索
auth.login|Se connecter|Accedi|Anmelden|Iniciar sesión|ログイン
auth.register|Créer un compte|Crea account|Konto erstellen|Crear cuenta|アカウント登録
auth.username|Nom utilisateur|Nome utente|Benutzername|Nombre de usuario|ユーザー名
auth.password|Mot de passe|Password|Passwort|Contraseña|パスワード
auth.usernamePlaceholder|Saisissez votre nom utilisateur|Inserisci il nome utente|Benutzernamen eingeben|Introduce tu usuario|ユーザー名を入力
auth.passwordPlaceholder|Saisissez votre mot de passe|Inserisci la password|Passwort eingeben|Introduce tu contraseña|パスワードを入力
auth.passwordMinimum|Au moins 6 caractères|Almeno 6 caratteri|Mindestens 6 Zeichen|Al menos 6 caracteres|6文字以上
auth.showPassword|Afficher le mot de passe|Mostra password|Passwort anzeigen|Mostrar contraseña|パスワードを表示
auth.hidePassword|Masquer le mot de passe|Nascondi password|Passwort verbergen|Ocultar contraseña|パスワードを隠す
auth.signingIn|Connexion…|Accesso…|Anmeldung…|Iniciando sesión…|ログイン中…
auth.registering|Création du compte…|Creazione account…|Konto wird erstellt…|Creando cuenta…|登録中…
auth.haveAccount|Vous avez déjà un compte ?|Hai già un account?|Bereits ein Konto?|¿Ya tienes una cuenta?|アカウントをお持ちですか？
auth.noAccount|Première visite ?|Non hai un account?|Noch kein Konto?|¿No tienes cuenta?|初めてご利用ですか？
auth.goLogin|Se connecter|Accedi|Anmelden|Iniciar sesión|ログインへ
auth.loginIdentity|Nom utilisateur ou e-mail|Nome utente o email|Benutzername oder E-Mail|Usuario o correo electrónico|ユーザー名またはメール
auth.loginIdentityPlaceholder|Saisissez votre nom utilisateur ou e-mail|Inserisci nome utente o email|Benutzernamen oder E-Mail eingeben|Introduce usuario o correo|ユーザー名またはメールを入力
auth.email|E-mail|Email|E-Mail|Correo electrónico|メールアドレス
auth.emailPlaceholder|Saisissez votre adresse e-mail|Inserisci il tuo indirizzo email|E-Mail-Adresse eingeben|Introduce tu correo electrónico|メールアドレスを入力
auth.emailCode|Code de vérification|Codice di verifica email|E-Mail-Bestätigungscode|Código de verificación|メール認証コード
auth.codePlaceholder|Code à 6 chiffres|Codice a 6 cifre|6-stelliger Code|Código de 6 dígitos|6桁のコード
auth.sendCode|Envoyer le code|Invia codice|Code senden|Enviar código|コードを送信
auth.sendingCode|Envoi…|Invio…|Wird gesendet…|Enviando…|送信中…
auth.resendCountdown|Renvoyer dans {seconds} s|Reinvia tra {seconds} s|Erneut senden in {seconds} s|Reenviar en {seconds} s|{seconds}秒後に再送
auth.codeSent|Code envoyé. Consultez votre boîte de réception et les indésirables. Valable 10 minutes.|Codice inviato. Controlla posta in arrivo e spam. Valido per 10 minuti.|Code gesendet. Posteingang und Spam prüfen. 10 Minuten gültig.|Código enviado. Revisa la bandeja de entrada y el spam. Válido 10 minutos.|コードを送信しました。受信箱と迷惑メールをご確認ください。有効期限は10分です。
auth.resetCodeSent|Si les informations correspondent à un compte actif, un code sera envoyé. Vérifiez vos e-mails et les indésirables.|Se i dati corrispondono a un account attivo, riceverai un codice. Controlla anche lo spam.|Wenn die Angaben zu einem aktiven Konto passen, wird ein Code gesendet. Auch den Spam-Ordner prüfen.|Si los datos coinciden con una cuenta activa, recibirás un código. Revisa también el spam.|入力情報が有効なアカウントと一致する場合、コードを送信します。迷惑メールもご確認ください。
auth.requestCodeFirst|Demandez un code de vérification.|Richiedi prima un codice di verifica.|Zuerst einen Bestätigungscode anfordern.|Solicita primero un código.|先に認証コードを取得してください。
auth.forgotPassword|Mot de passe oublié ?|Password dimenticata?|Passwort vergessen?|¿Olvidaste tu contraseña?|パスワードをお忘れですか？
auth.resetPassword|Réinitialiser le mot de passe|Reimposta password|Passwort zurücksetzen|Restablecer contraseña|パスワードを再設定
auth.resetHint|Saisissez votre nom utilisateur et votre e-mail vérifié.|Inserisci nome utente ed email verificata.|Benutzernamen und bestätigte E-Mail eingeben.|Introduce tu usuario y correo verificado.|ユーザー名と認証済みメールアドレスを入力してください。
auth.newPassword|Nouveau mot de passe|Nuova password|Neues Passwort|Nueva contraseña|新しいパスワード
auth.resetting|Réinitialisation…|Reimpostazione…|Wird zurückgesetzt…|Restableciendo…|再設定中…
auth.passwordReset|Mot de passe réinitialisé. Connectez-vous avec le nouveau.|Password reimpostata. Accedi con la nuova password.|Passwort zurückgesetzt. Mit dem neuen Passwort anmelden.|Contraseña restablecida. Inicia sesión con la nueva.|パスワードを再設定しました。新しいパスワードでログインしてください。
auth.bindEmail|Associer un e-mail|Collega email|E-Mail verknüpfen|Vincular correo|メールを登録
auth.bindHint|Vérifiez votre e-mail pour vous connecter et récupérer votre mot de passe.|Verifica la tua email per accedere e recuperare la password.|E-Mail bestätigen, um sich damit anzumelden und das Passwort wiederherzustellen.|Verifica tu correo para iniciar sesión y recuperar tu contraseña.|メール認証を行うと、メールでのログインとパスワード再設定が利用できます。
auth.currentPassword|Mot de passe actuel|Password attuale|Aktuelles Passwort|Contraseña actual|現在のパスワード
auth.binding|Association…|Collegamento…|Wird verknüpft…|Vinculando…|登録中…
auth.backToLibrary|Retour à la médiathèque|Torna alla raccolta|Zur Mediathek|Volver a la biblioteca|素材ライブラリへ戻る
library.title|Médias pour les réseaux sociaux|Contenuti per i social media|Social-Media-Medien|Recursos para redes sociales|ソーシャルメディア素材
library.searchPlaceholder|Rechercher par série, modèle ou fichier|Cerca serie, modello o nome file|Serie, Modell oder Dateiname suchen|Buscar serie, modelo o archivo|シリーズ・型番・ファイル名を検索
library.navigation|Navigation des médias|Navigazione contenuti|Mediennavigation|Navegación de recursos|素材ナビゲーション
library.search|Recherche : {query}|Ricerca: {query}|Suche: {query}|Búsqueda: {query}|検索：{query}
library.unable|Impossible de charger les médias|Impossibile caricare i contenuti|Medien konnten nicht geladen werden|No se pueden cargar los recursos|素材の読み込みに失敗しました
library.loading|Chargement des médias…|Caricamento contenuti…|Medien werden geladen…|Cargando recursos…|素材を読み込み中…
library.assetCount|{count} médias|{count} contenuti|{count} Medien|{count} recursos|素材 {count}件
library.itemCount|{count} éléments|{count} elementi|{count} Elemente|{count} elementos|{count}件
library.all|Tous les médias|Tutti i contenuti|Alle Medien|Todos los recursos|すべての素材
library.selectType|Choisir un type|Seleziona tipo|Typ auswählen|Seleccionar tipo|種類を選択
library.selectSeries|Choisir une série|Seleziona serie|Serie auswählen|Seleccionar serie|シリーズを選択
library.selectModel|Choisir un modèle|Seleziona modello|Modell auswählen|Seleccionar modelo|型番を選択
library.empty|Aucun média|Nessun contenuto|Noch keine Medien|No hay recursos|素材はありません
library.emptyDescription|Aucun média publié dans cette catégorie.|Nessun contenuto pubblicato in questa categoria.|In dieser Kategorie gibt es keine veröffentlichten Medien.|No hay recursos publicados en esta categoría.|このカテゴリには公開済みの素材がありません。
library.noMatches|Aucun résultat|Nessun risultato|Keine Treffer|No hay coincidencias|一致する素材がありません
library.noMatchesDescription|Essayez une autre recherche ou revenez à l’accueil.|Prova un’altra ricerca o torna alla home.|Andere Suche versuchen oder zur Startseite zurückkehren.|Prueba otra búsqueda o vuelve al inicio.|別のキーワードで検索するか、ホームに戻ってください。
library.pagination|Page {page} / {pages} · {count} médias|Pagina {page} / {pages} · {count} contenuti|Seite {page} / {pages} · {count} Medien|Página {page} / {pages} · {count} recursos|{page} / {pages}ページ · 素材 {count}件
library.previewUnavailable|Aperçu indisponible|Anteprima non disponibile|Vorschau nicht verfügbar|Vista previa no disponible|プレビューできません
library.selectAsset|Sélectionner {name}|Seleziona {name}|{name} auswählen|Seleccionar {name}|{name}を選択
library.deselectAsset|Désélectionner {name}|Deseleziona {name}|Auswahl von {name} aufheben|Deseleccionar {name}|{name}の選択を解除
library.selectPage|Sélectionner cette page|Seleziona questa pagina|Diese Seite auswählen|Seleccionar esta página|このページを全選択
library.deselectPage|Désélectionner cette page|Deseleziona questa pagina|Seitenauswahl aufheben|Deseleccionar esta página|このページの選択を解除
library.selected|{count} sélectionnés|{count} selezionati|{count} ausgewählt|{count} seleccionados|{count}件を選択中
library.clearSelection|Effacer la sélection|Cancella selezione|Auswahl aufheben|Borrar selección|選択を解除
library.downloadSelected|Télécharger la sélection|Scarica selezionati|Auswahl herunterladen|Descargar selección|選択した素材をダウンロード
library.autoContinue|Lancer automatiquement le fichier suivant|Avvia automaticamente il file successivo|Nächste Datei automatisch starten|Iniciar automáticamente el siguiente archivo|次のファイルを自動的に開始
library.preparingFile|Préparation du fichier…|Preparazione file…|Datei wird vorbereitet…|Preparando archivo…|ファイルを準備中…
library.downloadNext|Télécharger le suivant ({index}/{total})|Scarica successivo ({index}/{total})|Nächste Datei ({index}/{total})|Descargar siguiente ({index}/{total})|次をダウンロード（{index}/{total}）
library.downloadFile|Télécharger|Scarica|Herunterladen|Descargar|ダウンロード
library.downloadAgain|Télécharger à nouveau|Scarica di nuovo|Erneut herunterladen|Descargar de nuevo|再ダウンロード
library.retryFile|Réessayer|Riprova|Erneut versuchen|Reintentar|再試行
library.queueAllSubmitted|Tous les téléchargements ont été demandés|Tutti i download sono stati richiesti|Alle Downloads angefordert|Todas las descargas solicitadas|すべてのダウンロードを開始しました
library.queueTitle|File de téléchargement des originaux|Coda download originali|Download-Warteschlange der Originale|Cola de descarga de originales|オリジナルファイルのダウンロード待機列
library.queueProgress|{count}/{total} téléchargements demandés|{count}/{total} download richiesti|{count}/{total} Downloads angefordert|{count}/{total} descargas solicitadas|{count}/{total}件を開始済み
library.showQueue|Afficher la file|Mostra coda|Warteschlange anzeigen|Mostrar cola|待機列を表示
library.hideQueue|Masquer la file|Nascondi coda|Warteschlange ausblenden|Ocultar cola|待機列を隠す
library.queueHint|Téléchargez jusqu’à {count} originaux séparément, sans compression.|Scarica fino a {count} originali separatamente, senza compressione.|Bis zu {count} Originaldateien einzeln und unkomprimiert herunterladen.|Descarga hasta {count} originales por separado, sin compresión.|圧縮せずに最大{count}件のオリジナルを個別にダウンロードします。
library.queueHelp|Consultez les téléchargements du navigateur. Si les téléchargements automatiques sont bloqués, utilisez le bouton suivant ou téléchargez chaque fichier. Autorisez les téléchargements multiples si demandé.|Controlla i download del browser. Se i download automatici sono bloccati, usa il pulsante successivo o scarica i file singolarmente. Consenti download multipli se richiesto.|Downloads im Browser prüfen. Bei blockierten automatischen Downloads die nächste Datei oder einzelne Dateien herunterladen. Mehrere Downloads bei Nachfrage erlauben.|Revisa las descargas del navegador. Si se bloquean las automáticas, descarga el siguiente archivo o cada uno por separado. Permite varias descargas cuando se solicite.|保存状況はブラウザのダウンロード一覧で確認してください。自動ダウンロードがブロックされた場合は、次のファイルまたは各ファイルを個別にダウンロードしてください。確認画面で複数のダウンロードを許可してください。
library.queueFrame|Télécharger {name}|Scarica {name}|{name} herunterladen|Descargar {name}|{name}をダウンロード
library.queueFileAction|{action} : {name}|{action}: {name}|{action}: {name}|{action}: {name}|{action}：{name}
library.queueStates.pending|En attente|In attesa|Wartend|En espera|待機中
library.queueStates.preparing|Préparation du lien…|Preparazione link…|Link wird vorbereitet…|Preparando enlace…|リンクを準備中…
library.queueStates.ready|Prêt à télécharger|Pronto per il download|Bereit zum Download|Listo para descargar|ダウンロード可能
library.queueStates.submitted|Demandé · vérifiez les téléchargements|Richiesto · controlla i download|Angefordert · Browser prüfen|Solicitado · revisa las descargas|開始済み · ダウンロード一覧をご確認ください
library.queueStates.failed|Échec du démarrage · réessayez|Avvio non riuscito · riprova|Start fehlgeschlagen · erneut versuchen|No se pudo iniciar · reintentar|開始できませんでした · 再試行可能
library.preparingZip|Préparation du ZIP…|Preparazione ZIP…|ZIP wird vorbereitet…|Preparando ZIP…|ZIPを準備中…
library.saveZip|Télécharger le ZIP|Scarica ZIP|ZIP herunterladen|Descargar ZIP|ZIPをダウンロード
library.batchHint|Les originaux sélectionnés sont regroupés dans un ZIP. Maximum {count} fichiers / 2 Go par lot.|Gli originali selezionati vengono riuniti in uno ZIP. Massimo {count} file / 2 GB per lotto.|Ausgewählte Originale als ZIP herunterladen. Maximal {count} Dateien / 2 GB je Paket.|Los originales seleccionados se descargan en un ZIP. Máximo {count} archivos / 2 GB por lote.|選択したオリジナルをZIPにまとめます。1回あたり最大{count}ファイル・2 GBです。
library.limit|Maximum {count} fichiers par lot.|Massimo {count} file per lotto.|Maximal {count} Dateien je Paket.|Máximo {count} archivos por lote.|1回あたり最大{count}ファイルです。
library.sizeLimit|Maximum 2 Go par lot.|Massimo 2 GB per lotto.|Maximal 2 GB je Paket.|Máximo 2 GB por lote.|1回あたり最大2 GBです。
library.ready|{count} fichiers prêts. Cliquez sur Télécharger le ZIP.|{count} file pronti. Fai clic su Scarica ZIP.|{count} Dateien bereit. Auf ZIP herunterladen klicken.|{count} archivos listos. Pulsa Descargar ZIP.|{count}ファイルの準備ができました。「ZIPをダウンロード」を押してください。
library.transferring|Transfert du ZIP démarré. Vérifiez les téléchargements du navigateur.|Trasferimento ZIP avviato. Controlla i download del browser.|ZIP-Übertragung gestartet. Browser-Downloads prüfen.|Transferencia ZIP iniciada. Revisa las descargas del navegador.|ZIPの転送を開始しました。ブラウザのダウンロード一覧で確認してください。
library.sent|Transfert terminé sur le serveur. Vérifiez que le fichier est bien enregistré.|Trasferimento completato sul server. Verifica che il file sia stato salvato.|Serverübertragung abgeschlossen. Prüfen, ob die Datei gespeichert wurde.|Transferencia terminada en el servidor. Comprueba que se guardó el archivo.|サーバー側の転送が完了しました。ファイルが保存されたかご確認ください。
library.fallback|Le téléchargement ne démarre pas ? Ouvrez ce lien dans votre navigateur.|Il download non parte? Apri questo link nel browser.|Download startet nicht? Diesen Link im Browser öffnen.|¿No empieza la descarga? Abre este enlace en el navegador.|ダウンロードが始まらない場合は、このリンクをブラウザで開いてください。
library.frame|Téléchargement ZIP groupé|Download ZIP in blocco|ZIP-Sammeldownload|Descarga ZIP por lotes|一括ZIPダウンロード
library.prepareFailed|Impossible de préparer le ZIP. Réessayez.|Impossibile preparare lo ZIP. Riprova.|ZIP konnte nicht vorbereitet werden. Erneut versuchen.|No se pudo preparar el ZIP. Reintenta.|ZIPを準備できませんでした。再試行してください。
library.zipHelp|Gardez cette page ouverte. Sur iPhone, ouvrez le ZIP dans les téléchargements Safari puis dans Fichiers pour extraire les originaux.|Tieni aperta questa pagina. Su iPhone, apri lo ZIP dai download di Safari in File ed estrai gli originali.|Diese Seite geöffnet lassen. Auf dem iPhone das ZIP in Safari-Downloads und dann in Dateien öffnen und entpacken.|Mantén esta página abierta. En iPhone, abre el ZIP desde las descargas de Safari en Archivos para extraerlo.|転送中はこのページを開いたままにしてください。iPhoneではSafariのダウンロード一覧からZIPを「ファイル」で開き、展開してください。
library.interrupted|Téléchargement ZIP interrompu. Préparez-le à nouveau.|Download ZIP interrotto. Preparalo di nuovo.|ZIP-Download unterbrochen. Erneut vorbereiten.|Descarga ZIP interrumpida. Prepárala de nuevo.|ZIPのダウンロードが中断されました。再度準備してください。
detail.close|Fermer les détails|Chiudi dettagli|Details schließen|Cerrar detalles|詳細を閉じる
detail.loadingVideo|Chargement de la vidéo…|Caricamento video…|Video wird geladen…|Cargando vídeo…|動画を読み込み中…
detail.loadingPreview|Chargement de l’aperçu…|Caricamento anteprima…|Vorschau wird geladen…|Cargando vista previa…|プレビューを読み込み中…
detail.demoCover|Couverture de démo · Ajoutez une vidéo pour la lire|Copertina demo · Carica un video per riprodurlo|Demovorschau · Video zum Abspielen hochladen|Portada demo · Sube un vídeo para reproducirlo|デモ画像 · 動画をアップロードすると再生できます
detail.imageFailed|Impossible de charger l’image. Rouvrez-la ou téléchargez l’original.|Impossibile caricare l’immagine. Riaprila o scarica l’originale.|Bild konnte nicht geladen werden. Erneut öffnen oder Original herunterladen.|No se pudo cargar la imagen. Ábrela de nuevo o descarga el original.|画像を表示できません。開き直すか、オリジナルをダウンロードしてください。
detail.videoFailed|Impossible de lire la vidéo. Réessayez ou téléchargez l’original.|Impossibile riprodurre il video. Riprova o scarica l’originale.|Video konnte nicht abgespielt werden. Erneut versuchen oder Original herunterladen.|No se pudo reproducir el vídeo. Reintenta o descarga el original.|動画を再生できません。再試行するか、オリジナルをダウンロードしてください。
detail.retryVideo|Recharger la vidéo|Ricarica video|Video neu laden|Recargar vídeo|動画を再読み込み
detail.demoNotice|Ce média de démonstration ne contient aucun original.|Questo contenuto demo non include il file originale.|Dieses Demomedium enthält keine Originaldatei.|Este recurso demo no incluye un archivo original.|デモ素材にオリジナルファイルはありません。
detail.originalDownload|Téléchargement de l’original|Download originale|Originaldatei herunterladen|Descarga del original|オリジナルのダウンロード
detail.originalLink|Lien original|Link originale|Originallink|Enlace original|オリジナルのリンク
detail.preparing|Préparation…|Preparazione…|Wird vorbereitet…|Preparando…|準備中…
detail.starting|Démarrage…|Avvio…|Wird gestartet…|Iniciando…|開始中…
detail.download|Télécharger l’original|Scarica originale|Original herunterladen|Descargar original|オリジナルをダウンロード
detail.prepareAgain|Préparer à nouveau|Prepara di nuovo|Erneut vorbereiten|Preparar de nuevo|再度準備
detail.saveHelp|Consultez les téléchargements du navigateur. Sur iPhone, ouvrez le fichier dans Safari puis utilisez Partager pour l’enregistrer dans Fichiers ou Photos.|Controlla i download del browser. Su iPhone, apri il file in Safari e usa Condividi per salvarlo in File o Foto.|Browser-Downloads prüfen. Auf dem iPhone die Datei in Safari öffnen und über Teilen in Dateien oder Fotos sichern.|Revisa las descargas. En iPhone, abre el archivo en Safari y usa Compartir para guardarlo en Archivos o Fotos.|ブラウザのダウンロード一覧をご確認ください。iPhoneではSafariでファイルを開き、共有メニューから「ファイル」や「写真」に保存できます。
detail.openOriginal|Ouvrir l’original|Apri originale|Original öffnen|Abrir original|オリジナルを開く
detail.copyOriginal|Copier le lien original|Copia link originale|Originallink kopieren|Copiar enlace original|オリジナルのリンクをコピー
detail.manualCopy|Copie impossible. Appuyez longuement sur le lien et choisissez Copier.|Copia non riuscita. Tieni premuto il link e scegli Copia.|Kopieren fehlgeschlagen. Link gedrückt halten und kopieren.|No se pudo copiar. Mantén pulsado el enlace y selecciona Copiar.|コピーできませんでした。リンクを長押ししてコピーしてください。
detail.frame|Téléchargement original|Download originale|Original-Download|Descarga original|オリジナルのダウンロード
detail.demoDownload|Aucun original disponible pour cette démo. Ajoutez un vrai média.|Questa demo non ha un originale. Carica un contenuto reale.|Für diese Demo ist kein Original verfügbar. Echtes Medium hochladen.|Esta demo no tiene original. Sube un recurso real.|デモにオリジナルはありません。実際の素材をアップロードしてください。
detail.closeNotice|Fermer l’avis|Chiudi avviso|Hinweis schließen|Cerrar aviso|通知を閉じる
detail.sessionExpired|Session expirée. Reconnectez-vous pour télécharger.|Sessione scaduta. Accedi di nuovo per scaricare.|Sitzung abgelaufen. Zum Herunterladen erneut anmelden.|Sesión caducada. Inicia sesión para descargar.|セッションが切れました。再ログインしてダウンロードしてください。
detail.prepareFailed|Impossible de préparer le téléchargement. Réessayez.|Impossibile preparare il download. Riprova.|Download konnte nicht vorbereitet werden. Erneut versuchen.|No se pudo preparar la descarga. Reintenta.|ダウンロードを準備できませんでした。再試行してください。
detail.invalidLink|Lien invalide. Réessayez.|Link non valido. Riprova.|Ungültiger Link. Erneut versuchen.|Enlace no válido. Reintenta.|リンクが無効です。再試行してください。
detail.ready|Lien prêt. Cliquez à nouveau sur Télécharger l’original.|Link pronto. Fai di nuovo clic su Scarica originale.|Link bereit. Erneut auf Original herunterladen klicken.|Enlace listo. Pulsa de nuevo Descargar original.|リンクの準備ができました。もう一度ダウンロードを押してください。
detail.networkFailed|Échec ou délai dépassé. Vérifiez la connexion et réessayez.|Operazione non riuscita o scaduta. Controlla la connessione e riprova.|Fehler oder Zeitüberschreitung. Verbindung prüfen und erneut versuchen.|Error o tiempo agotado. Revisa tu conexión y reintenta.|準備に失敗したかタイムアウトしました。接続を確認して再試行してください。
detail.started|Téléchargement demandé. Vérifiez votre navigateur.|Download richiesto. Controlla il browser.|Download angefordert. Browser prüfen.|Descarga solicitada. Revisa el navegador.|ダウンロードを開始しました。ブラウザでご確認ください。
detail.copied|Lien copié. Connectez-vous à la médiathèque pour l’ouvrir.|Link copiato. Accedi alla raccolta per aprirlo.|Link kopiert. Zum Öffnen an der Mediathek anmelden.|Enlace copiado. Inicia sesión en la biblioteca para abrirlo.|リンクをコピーしました。開くにはログインが必要です。
detail.copyDenied|Copie bloquée par le navigateur. Appuyez longuement sur le lien.|Copia bloccata dal browser. Tieni premuto il link per copiarlo.|Browser hat Kopieren blockiert. Link gedrückt halten und kopieren.|El navegador bloqueó la copia. Mantén pulsado el enlace para copiarlo.|ブラウザがコピーをブロックしました。リンクを長押ししてコピーしてください。
fields.product|PRODUIT|PRODOTTO|PRODUKT|PRODUCTO|製品
fields.sourceType|TYPE DE PROVENANCE|TIPO DI ORIGINE|HERKUNFTSTYP|TIPO DE ORIGEN|提供元の種類
fields.type|TYPE|TIPO|TYP|TIPO|種類
fields.series|SÉRIE|SERIE|SERIE|SERIE|シリーズ
fields.model|MODÈLE|MODELLO|MODELL|MODELO|型番
fields.sku|SKU|SKU|SKU|SKU|SKU
fields.platform|PLATEFORME|PIATTAFORMA|PLATTFORM|PLATAFORMA|プラットフォーム
fields.theme|THÈME|TEMA|THEMA|TEMA|テーマ
fields.source|SOURCE|ORIGINE|QUELLE|FUENTE|提供元
fields.aspectRatio|FORMAT|FORMATO|SEITENVERHÄLTNIS|RELACIÓN DE ASPECTO|アスペクト比
fields.vehicleBrand|MARQUE DU VÉHICULE|MARCA VEICOLO|FAHRZEUGMARKE|MARCA DEL VEHÍCULO|車両ブランド
fields.vehicleBrandModel|MODÈLE DU VÉHICULE|MODELLO VEICOLO|FAHRZEUGMODELL|MODELO DEL VEHÍCULO|車種
fields.commercialUseStatus|UTILISATION COMMERCIALE|USO COMMERCIALE|KOMMERZIELLE NUTZUNG|USO COMERCIAL|商用利用状況
fields.licenseTerm|DURÉE DE LICENCE|DURATA LICENZA|LIZENZDAUER|PLAZO DE LICENCIA|ライセンス期間
errors.featureUnavailable|Fonction indisponible. Contactez un administrateur.|Funzione non disponibile. Contatta l’amministratore.|Funktion nicht verfügbar. Administration kontaktieren.|Función no disponible. Contacta al administrador.|この機能は利用できません。管理者にお問い合わせください。
errors.batchCount|Sélectionnez entre 1 et 50 médias.|Seleziona da 1 a 50 contenuti.|Zwischen 1 und 50 Medien auswählen.|Selecciona entre 1 y 50 recursos.|1〜50件の素材を選択してください。
errors.generic|La demande a échoué. Réessayez.|Richiesta non riuscita. Riprova.|Anfrage fehlgeschlagen. Erneut versuchen.|La solicitud falló. Reintenta.|リクエストに失敗しました。再試行してください。
errors.network|Connexion impossible. Vérifiez votre réseau.|Connessione non riuscita. Controlla la rete.|Verbindung fehlgeschlagen. Netzwerk prüfen.|Error de conexión. Revisa tu red.|接続に失敗しました。ネットワークをご確認ください。
errors.response|Réponse inattendue du serveur. Réessayez.|Risposta inattesa del server. Riprova.|Unerwartete Serverantwort. Erneut versuchen.|Respuesta inesperada del servidor. Reintenta.|サーバーの応答が異常です。再試行してください。
errors.login|Connectez-vous à la médiathèque.|Accedi alla raccolta.|An der Mediathek anmelden.|Inicia sesión en la biblioteca.|素材ライブラリにログインしてください。
errors.invalidLogin|Nom utilisateur ou mot de passe incorrect.|Nome utente o password errati.|Benutzername oder Passwort falsch.|Usuario o contraseña incorrectos.|ユーザー名またはパスワードが正しくありません。
errors.invalidEmail|Saisissez une adresse e-mail valide.|Inserisci un indirizzo email valido.|Gültige E-Mail-Adresse eingeben.|Introduce un correo válido.|有効なメールアドレスを入力してください。
errors.duplicateIdentity|Ce nom utilisateur ou e-mail est déjà utilisé.|Nome utente o email già in uso.|Benutzername oder E-Mail bereits vergeben.|Este usuario o correo ya está en uso.|このユーザー名またはメールは使用済みです。
errors.mailUnavailable|Vérification e-mail non configurée. Contactez un administrateur.|Verifica email non configurata. Contatta l’amministratore.|E-Mail-Bestätigung nicht eingerichtet. Administration kontaktieren.|Verificación de correo sin configurar. Contacta al administrador.|メール認証が設定されていません。管理者にお問い合わせください。
errors.mailFailed|Impossible d’envoyer le code. Réessayez plus tard.|Impossibile inviare il codice. Riprova più tardi.|Code konnte nicht gesendet werden. Später erneut versuchen.|No se pudo enviar el código. Reintenta más tarde.|コードを送信できませんでした。しばらくしてから再試行してください。
errors.mailRate|Trop de demandes de code. Réessayez plus tard.|Troppe richieste di codice. Riprova più tardi.|Zu viele Codeanfragen. Später erneut versuchen.|Demasiadas solicitudes de código. Reintenta más tarde.|送信回数が多すぎます。しばらくしてから再試行してください。
errors.verifyRate|Trop de tentatives. Réessayez plus tard.|Troppi tentativi. Riprova più tardi.|Zu viele Versuche. Später erneut versuchen.|Demasiados intentos. Reintenta más tarde.|試行回数が多すぎます。しばらくしてから再試行してください。
errors.codeInvalid|Code invalide ou expiré. Demandez-en un nouveau.|Codice non valido o scaduto. Richiedine uno nuovo.|Code ungültig oder abgelaufen. Neuen anfordern.|Código no válido o caducado. Solicita uno nuevo.|コードが無効または期限切れです。再取得してください。
errors.codeFormat|Saisissez le code à 6 chiffres.|Inserisci il codice a 6 cifre.|6-stelligen Code eingeben.|Introduce el código de 6 dígitos.|6桁の認証コードを入力してください。
errors.codeRequired|Demandez d’abord un code de vérification.|Richiedi prima un codice di verifica.|Zuerst einen Bestätigungscode anfordern.|Solicita primero un código de verificación.|先に認証コードを取得してください。
errors.alreadyLinked|Un e-mail est déjà vérifié. Contactez un administrateur pour le modifier.|Email già verificata. Contatta l’amministratore per cambiarla.|Bereits bestätigte E-Mail. Für Änderungen Administration kontaktieren.|La cuenta ya tiene un correo verificado. Contacta al administrador para cambiarlo.|認証済みメールが登録されています。変更は管理者にお問い合わせください。
errors.currentPassword|Mot de passe actuel incorrect.|Password attuale errata.|Aktuelles Passwort falsch.|La contraseña actual es incorrecta.|現在のパスワードが正しくありません。
errors.disabled|Compte désactivé. Contactez un administrateur.|Account disattivato. Contatta l’amministratore.|Konto deaktiviert. Administration kontaktieren.|Cuenta desactivada. Contacta al administrador.|アカウントは無効です。管理者にお問い合わせください。
errors.duplicate|Ce nom utilisateur existe déjà.|Questo nome utente esiste già.|Dieser Benutzername existiert bereits.|Este usuario ya existe.|このユーザー名は登録済みです。
errors.usernameMin|Le nom utilisateur doit contenir au moins 3 caractères.|Il nome utente deve avere almeno 3 caratteri.|Benutzername muss mindestens 3 Zeichen lang sein.|El usuario debe tener al menos 3 caracteres.|ユーザー名は3文字以上で入力してください。
errors.usernameMax|Le nom utilisateur ne doit pas dépasser 80 caractères.|Il nome utente non può superare 80 caratteri.|Benutzername darf höchstens 80 Zeichen lang sein.|El usuario debe tener como máximo 80 caracteres.|ユーザー名は80文字以内で入力してください。
errors.usernameFormat|Utilisez des lettres, chiffres, _, ., arobase et tirets.|Usa lettere, numeri, _, ., chiocciola e trattini.|Buchstaben, Zahlen, _, ., At-Zeichen und Bindestriche verwenden.|Usa letras, números, _, ., arroba y guiones.|英数字・アンダースコア・ドット・アットマーク・ハイフンを使用してください。
errors.passwordMin|Le mot de passe doit contenir au moins 6 caractères.|La password deve avere almeno 6 caratteri.|Passwort muss mindestens 6 Zeichen lang sein.|La contraseña debe tener al menos 6 caracteres.|パスワードは6文字以上で入力してください。
errors.passwordMax|Le mot de passe ne doit pas dépasser 128 caractères.|La password non può superare 128 caratteri.|Passwort darf höchstens 128 Zeichen lang sein.|La contraseña debe tener como máximo 128 caracteres.|パスワードは128文字以内で入力してください。
errors.loginRate|Trop de tentatives de connexion. Réessayez plus tard.|Troppi tentativi di accesso. Riprova più tardi.|Zu viele Anmeldeversuche. Später erneut versuchen.|Demasiados intentos de acceso. Reintenta más tarde.|ログイン試行回数が多すぎます。しばらくしてから再試行してください。
errors.registerRate|Trop d’inscriptions. Réessayez plus tard.|Troppe registrazioni. Riprova più tardi.|Zu viele Registrierungen. Später erneut versuchen.|Demasiados registros. Reintenta más tarde.|登録回数が多すぎます。しばらくしてから再試行してください。
errors.unavailable|Service temporairement indisponible. Réessayez plus tard.|Servizio temporaneamente non disponibile. Riprova più tardi.|Dienst vorübergehend nicht verfügbar. Später erneut versuchen.|Servicio temporalmente no disponible. Reintenta más tarde.|サービスを一時的に利用できません。しばらくしてから再試行してください。
errors.assetMissing|Média introuvable ou non publié.|Contenuto mancante o non pubblicato.|Medium fehlt oder ist nicht veröffentlicht.|El recurso no existe o ya no está publicado.|素材が存在しないか公開が終了しています。
errors.demo|Les démonstrations ne contiennent pas d’originaux.|Le demo non includono file originali.|Demos enthalten keine Originaldateien.|Las demos no incluyen originales.|デモにオリジナルファイルはありません。
errors.fileMissing|Fichier original introuvable.|File originale mancante.|Originaldatei fehlt.|No se encuentra el archivo original.|オリジナルファイルが見つかりません。
errors.storage|Stockage non configuré. Contactez un administrateur.|Archiviazione non configurata. Contatta l’amministratore.|Speicher nicht eingerichtet. Administration kontaktieren.|Almacenamiento sin configurar. Contacta al administrador.|ストレージが設定されていません。管理者にお問い合わせください。
errors.ossDenied|Accès au stockage refusé. Contactez un administrateur.|Accesso all’archiviazione negato. Contatta l’amministratore.|Speicherzugriff verweigert. Administration kontaktieren.|Acceso al almacenamiento denegado. Contacta al administrador.|ストレージへのアクセスが拒否されました。管理者にお問い合わせください。
errors.ossFailed|Stockage inaccessible. Réessayez.|Archiviazione non raggiungibile. Riprova.|Speicher nicht erreichbar. Erneut versuchen.|Almacenamiento inaccesible. Reintenta.|ストレージに接続できません。再試行してください。
errors.archived|Fichier archivé. Restaurez-le avant de télécharger.|File archiviato. Ripristinalo prima del download.|Datei archiviert. Vor dem Download wiederherstellen.|Archivo archivado. Restáuralo antes de descargar.|アーカイブ済みです。ダウンロード前に復元してください。
errors.scope|Le média est hors des dossiers autorisés.|Il contenuto è fuori dalle cartelle consentite.|Medium liegt außerhalb der erlaubten Ordner.|El recurso está fuera de las carpetas permitidas.|許可されたフォルダ外の素材です。
errors.batchMissing|Certains médias sont introuvables ou non publiés. Actualisez la sélection.|Alcuni contenuti mancano o non sono pubblicati. Aggiorna la selezione.|Einige Medien fehlen oder sind nicht veröffentlicht. Auswahl aktualisieren.|Algunos recursos no existen o no están publicados. Actualiza la selección.|一部の素材が存在しないか公開されていません。選択を更新してください。
errors.batchDemo|Retirez les démonstrations de la sélection.|Rimuovi le demo dalla selezione.|Demos aus der Auswahl entfernen.|Quita las demos de la selección.|選択からデモを除外してください。
errors.batchSize|Chaque lot doit être inférieur ou égal à 2 Go.|Ogni lotto deve essere al massimo 2 GB.|Jedes Paket darf höchstens 2 GB groß sein.|Cada lote debe ser de 2 GB como máximo.|1回あたり2 GB以下にしてください。
errors.batchBusy|Trop de demandes. Réessayez plus tard.|Troppe richieste. Riprova più tardi.|Zu viele Anfragen. Später erneut versuchen.|Demasiadas solicitudes. Reintenta más tarde.|リクエストが多すぎます。しばらくしてから再試行してください。
errors.batchExpired|Lien expiré. Préparez à nouveau le téléchargement.|Link scaduto. Prepara di nuovo il download.|Link abgelaufen. Download erneut vorbereiten.|Enlace caducado. Prepara la descarga de nuevo.|リンクが期限切れです。再度準備してください。
errors.batchActive|Un transfert est déjà en cours. Attendez sa fin.|Un trasferimento è già in corso. Attendi il termine.|Eine Übertragung läuft bereits. Abschluss abwarten.|Ya hay una transferencia en curso. Espera a que termine.|すでに転送中です。完了するまでお待ちください。
errors.batchAgain|Préparez à nouveau le téléchargement groupé.|Prepara di nuovo il download in blocco.|Sammeldownload erneut vorbereiten.|Prepara de nuevo la descarga por lotes.|一括ダウンロードを再度準備してください。
errors.filesMissing|Certains originaux sont introuvables. Actualisez la sélection.|Alcuni originali mancano. Aggiorna la selezione.|Einige Originale fehlen. Auswahl aktualisieren.|Faltan algunos originales. Actualiza la selección.|一部のオリジナルが見つかりません。選択を更新してください。
errors.filesUnavailable|Certains originaux sont inaccessibles. Réessayez plus tard.|Alcuni originali non sono disponibili. Riprova più tardi.|Einige Originale sind nicht verfügbar. Später erneut versuchen.|Algunos originales no están disponibles. Reintenta más tarde.|一部のオリジナルを利用できません。しばらくしてから再試行してください。
errors.interrupted|Téléchargement interrompu. Préparez-le à nouveau.|Download interrotto. Preparalo di nuovo.|Download unterbrochen. Erneut vorbereiten.|Descarga interrumpida. Prepárala de nuevo.|ダウンロードが中断されました。再度準備してください。
errors.downloadFailed|Téléchargement groupé échoué. Réessayez plus tard.|Download in blocco non riuscito. Riprova più tardi.|Sammeldownload fehlgeschlagen. Später erneut versuchen.|Descarga por lotes fallida. Reintenta más tarde.|一括ダウンロードに失敗しました。しばらくしてから再試行してください。
errors.readFailed|Impossible de lire l’original.|Impossibile leggere l’originale.|Originaldatei konnte nicht gelesen werden.|No se pudo leer el original.|オリジナルファイルを読み込めません。
`;

type Tree = { [key: string]: string | Tree };
export const additionalMessages: Record<'fr' | 'it' | 'de' | 'es' | 'ja', Tree> = { fr: {}, it: {}, de: {}, es: {}, ja: {} };
for (const row of rows.trim().split('\n')) {
  const [key, ...values] = row.split('|');
  if (!key || values.length !== 5) throw new Error('Invalid translation row: ' + key);
  for (const [index, code] of (['fr', 'it', 'de', 'es', 'ja'] as const).entries()) {
    let cursor = additionalMessages[code];
    const parts = key.split('.');
    for (const part of parts.slice(0, -1)) cursor = (cursor[part] ||= {}) as Tree;
    cursor[parts.at(-1)!] = values[index]!;
  }
}
export function messageKeys(tree: Tree = en, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) => typeof value === 'string' ? [prefix + key] : messageKeys(value, prefix + key + '.'));
}
