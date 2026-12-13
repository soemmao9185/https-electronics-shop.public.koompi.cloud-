# ហាងអេឡិចត្រូនិច (Node.js + PostgreSQL)

## ការ host លើ koompi.cloud
1. ចូលគណនី https://koompi.cloud
2. បង្កើត Database ប្រភេទ PostgreSQL ហើយចម្លង connection URL
3. ដាក់កូដនេះលើ GitHub repository (private) រួចបង្កើត App ពី repository នោះ (មាន Dockerfile រួចហើយ, port 3000)
4. ដាក់ Environment variables ដូចក្នុង .env.example៖
   DATABASE_URL, SESSION_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD,
   BANK_NAME, BANK_ACCOUNT_NAME, BANK_ACCOUNT_NUMBER
5. Deploy រួចចូល Admin ដោយ ADMIN_EMAIL / ADMIN_PASSWORD

## ចំណាំ
- ការផ្ទេរប្រាក់ត្រូវពិនិត្យដោយដៃ៖ ផ្ទៀងផ្ទាត់ក្នុងកម្មវិធីធនាគារ មុនចុច "បានទទួលប្រាក់" (រូបវិក្កយបត្រអាចក្លែងបាន)
- ទំនិញ និងតម្លៃដែលមានស្រាប់ជាគំរូ សូមកែក្នុង Admin (ប្តូររូបដោយ upload បាន, JPG/PNG/WEBP ≤ 3MB)
- ADMIN_PASSWORD ប្រើតែពេលបង្កើត Admin លើកដំបូង
- មិនទាន់មានមុខងារភ្លេចពាក្យសម្ងាត់ទេ
