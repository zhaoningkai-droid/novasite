import type { SiteLocale } from '@/platform/site-locales'

type Copy = readonly [string, string, string, string, string, string, string, string, string, string, string, string]
const copy: Record<SiteLocale, Copy> = {
  zh: ['您的姓名','公司名称','电话 / WhatsApp','邮箱','需求描述','国家','地址','采购数量','意向产品','提交询盘','询盘已提交。','提交失败，请稍后重试。'],
  en: ['Your name','Company name','Phone / WhatsApp','Email','Your message','Country','Address','Order quantity','Product of interest','Send inquiry','Inquiry submitted.','Submission failed. Please try again.'],
  es: ['Su nombre','Empresa','Teléfono / WhatsApp','Correo electrónico','Su mensaje','País','Dirección','Cantidad','Producto de interés','Enviar consulta','Consulta enviada.','No se pudo enviar. Inténtelo de nuevo.'],
  fr: ['Votre nom','Entreprise','Téléphone / WhatsApp','E-mail','Votre message','Pays','Adresse','Quantité','Produit souhaité','Envoyer la demande','Demande envoyée.','Échec de l’envoi. Réessayez.'],
  de: ['Ihr Name','Unternehmen','Telefon / WhatsApp','E-Mail','Ihre Nachricht','Land','Adresse','Menge','Gewünschtes Produkt','Anfrage senden','Anfrage gesendet.','Senden fehlgeschlagen. Bitte erneut versuchen.'],
  pt: ['Seu nome','Empresa','Telefone / WhatsApp','E-mail','Sua mensagem','País','Endereço','Quantidade','Produto de interesse','Enviar consulta','Consulta enviada.','Falha no envio. Tente novamente.'],
  ru: ['Ваше имя','Компания','Телефон / WhatsApp','Эл. почта','Сообщение','Страна','Адрес','Количество','Интересующий товар','Отправить запрос','Запрос отправлен.','Ошибка отправки. Повторите попытку.'],
  ar: ['اسمك','الشركة','الهاتف / واتساب','البريد الإلكتروني','رسالتك','الدولة','العنوان','الكمية','المنتج المطلوب','إرسال الاستفسار','تم إرسال الاستفسار.','تعذر الإرسال. حاول مجددًا.'],
  ja: ['お名前','会社名','電話 / WhatsApp','メール','お問い合わせ内容','国','住所','数量','ご希望の商品','問い合わせを送信','送信しました。','送信できませんでした。再試行してください。'],
  ko: ['이름','회사명','전화 / WhatsApp','이메일','문의 내용','국가','주소','수량','관심 제품','문의 보내기','문의가 전송되었습니다.','전송에 실패했습니다. 다시 시도하세요.'],
  id: ['Nama Anda','Nama perusahaan','Telepon / WhatsApp','Email','Pesan Anda','Negara','Alamat','Jumlah','Produk yang diminati','Kirim pertanyaan','Pertanyaan terkirim.','Pengiriman gagal. Coba lagi.'],
}
export function inquiryFormCopy(locale: SiteLocale) {
  const [name, company, phone, email, message, country, address, capacity, product, submit, success, failure] = copy[locale]
  return { name, company, phone, email, message, country, address, capacity, product, submit, success, failure }
}
