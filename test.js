import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

console.log("TEST1" + supabaseUrl)
console.log("Test2" + supabaseAnonKey)
//export const supabase = createClient("https://ffkgksnuksrgjscqgxfz.supabase.co", "sb_publishable_MZTKA1mNHGI1-xd-lO3yMg_v62Q3bCK")
export const supabase = createClient(supabaseUrl, supabaseAnonKey)


// async function testRegister(email, password) {
//   const { data, error } = await supabase.auth.signUp({
//     email: email,
//     password: password,
//   })

//   if (error) {
//     console.error('❌ Registration Failed:', error.message)
//   } else {
//     console.log('✅ Registration Successful! User Data:', data.user)
//     // If "Confirm email" is active, data.user.identities will show "unconfirmed" status
//   }
// }

async function testLogin(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email,
    password: password,
  })

  if (error) {
    console.error('❌ Login Failed:', error.message)
  } else {
    console.log('✅ Login Successful! Active Session:', data.session)
  }
}

testLogin("nonukalra76@gmail.com", "James.700");