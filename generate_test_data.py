import csv
import uuid
import random

DATA_FILE = 'data.csv'
CAT_FILE = 'categories.csv'

incomes = []
expenses = []

with open(CAT_FILE, 'r', encoding='utf-8') as f:
    for row in csv.DictReader(f):
        if row['type'] == '収入':
            incomes.append(row['name'])
        elif row['type'] == '支出':
            expenses.append(row['name'])

if not incomes: incomes = ['給料']
if not expenses: expenses = ['食費', '日用品']

new_records = []
for i in range(1, 13):
    new_records.append({
        'id': str(uuid.uuid4()),
        'type': '収入',
        'category': random.choice(incomes),
        'month': f'2026-{i:02d}',
        'amount': random.randint(25, 40) * 10000
    })

for _ in range(50):
    new_records.append({
        'id': str(uuid.uuid4()),
        'type': '支出',
        'category': random.choice(expenses),
        'month': f'2026-{random.randint(1,12):02d}',
        'amount': random.randint(1, 15) * 1000
    })

with open(DATA_FILE, 'a', encoding='utf-8', newline='') as f:
    writer = csv.DictWriter(f, fieldnames=['id', 'type', 'category', 'month', 'amount'])
    writer.writerows(new_records)
print("Data written successfully.")
