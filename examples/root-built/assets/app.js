const response = await fetch(new URL('./edition.json', import.meta.url))
document.querySelector('#edition').textContent = (await response.json()).edition
