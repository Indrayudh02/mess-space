// opens whichever UPI app is on the phone, with the payment filled in
export const UPI_ID = /^[A-Za-z0-9._-]{2,}@[A-Za-z][A-Za-z0-9.-]+$/

export const upiLink = (id, name, amount, note) =>
  `upi://pay?pa=${id}&pn=${encodeURIComponent(name || 'Mess')}${amount > 0 ? `&am=${Number(amount).toFixed(2)}` : ''}&cu=INR&tn=${encodeURIComponent(note)}`

export const onPhone = /Android|iPhone|iPad/i.test(navigator.userAgent)
