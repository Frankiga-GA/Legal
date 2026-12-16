import requests
import json

url = 'https://hpxtnzcnvtqinchqarms.supabase.co'
key = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhweHRuemNudnRxaW5jaHFhcm1zIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4MDU3MzU5NywiZXhwIjoyMDk2MTQ5NTk3fQ.4qf_MgD1qqDSp3Cw-Pf-XKKtjgX3euWPaIsoocIed7U'
headers = {'apikey': key, 'Authorization': f'Bearer {key}'}

print("=== BUCKETS ===")
r = requests.get(f"{url}/storage/v1/bucket", headers=headers)
print(r.status_code, r.text)

print("=== USER_PREFERENCES ===")
r2 = requests.get(f"{url}/rest/v1/user_preferences?limit=5", headers=headers)
print(r2.status_code, r2.text)

print("=== PERSONAL_ASSISTANTS ===")
r3 = requests.get(f"{url}/rest/v1/personal_assistants?limit=2", headers=headers)
print(r3.status_code, r3.text)

print("=== REST API ROOT (OpenAPI) ===")
r4 = requests.get(f"{url}/rest/v1/", headers=headers)
if r4.status_code == 200:
    defs = r4.json().get('definitions', {})
    print("Tables in Supabase:", list(defs.keys()))
