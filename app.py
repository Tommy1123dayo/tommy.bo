import os
import csv
import uuid
import shutil
import json
from flask import Flask, render_template, request, jsonify
from datetime import datetime

app = Flask(__name__)

DATA_FILE = 'data.csv'
CAT_FILE = 'categories.csv'

def read_csv(filepath):
    if not os.path.exists(filepath):
        return []
    with open(filepath, mode='r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        return list(reader)

def write_csv(filepath, fieldnames, data):
    with open(filepath, mode='w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(data)

def append_to_backup(row):
    backup_file = 'data_backup.csv'
    fieldnames = ['id', 'type', 'categoryId', 'detail', 'month', 'amount', 'date']
    file_exists = os.path.exists(backup_file)
    with open(backup_file, mode='a', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        if not file_exists:
            writer.writeheader()
        writer.writerow(row)

@app.route('/')
def index():
    return render_template('index.html')

# --- Categories API ---
@app.route('/api/categories', methods=['GET'])
def get_categories():
    data = read_csv(CAT_FILE)
    return jsonify(data)

@app.route('/api/categories', methods=['POST'])
def add_category():
    req = request.json
    data = read_csv(CAT_FILE)
    new_cat = {
        'id': str(uuid.uuid4()),
        'type': req.get('type'),
        'name': req.get('name')
    }
    data.append(new_cat)
    write_csv(CAT_FILE, ['id', 'type', 'name'], data)
    return jsonify(new_cat), 201

@app.route('/api/categories/<cat_id>', methods=['PUT'])
def update_category(cat_id):
    req = request.json
    data = read_csv(CAT_FILE)
    for row in data:
        if row['id'] == cat_id:
            row['type'] = req.get('type', row['type'])
            row['name'] = req.get('name', row['name'])
            break
    write_csv(CAT_FILE, ['id', 'type', 'name'], data)
    return jsonify({'status': 'success'})

@app.route('/api/categories/<cat_id>', methods=['DELETE'])
def delete_category(cat_id):
    data = read_csv(CAT_FILE)
    data = [row for row in data if row['id'] != cat_id]
    write_csv(CAT_FILE, ['id', 'type', 'name'], data)
    return jsonify({'status': 'success'})

# --- Data API ---
@app.route('/api/data', methods=['GET'])
def get_data():
    data = read_csv(DATA_FILE)
    for row in data:
        if 'date' not in row or not row['date']:
            month_val = row.get('month', '2026-01')
            row['date'] = f"{month_val}-01"
    return jsonify(data)

@app.route('/api/data', methods=['POST'])
def add_data():
    req = request.json
    data = read_csv(DATA_FILE)
    new_record = {
        'id': str(uuid.uuid4()),
        'type': req.get('type'),
        'categoryId': req.get('categoryId'),
        'detail': req.get('detail', ''),
        'month': req.get('month'),
        'amount': req.get('amount'),
        'date': req.get('date')
    }
    data.append(new_record)
    write_csv(DATA_FILE, ['id', 'type', 'categoryId', 'detail', 'month', 'amount', 'date'], data)
    return jsonify(new_record), 201

@app.route('/api/data/<rec_id>', methods=['PUT'])
def update_data(rec_id):
    req = request.json
    data = read_csv(DATA_FILE)
    old_row = None
    for row in data:
        if row['id'] == rec_id:
            old_row = row.copy()
            row['type'] = req.get('type', row['type'])
            row['categoryId'] = req.get('categoryId', row.get('categoryId'))
            row['detail'] = req.get('detail', row.get('detail', ''))
            row['month'] = req.get('month', row['month'])
            row['amount'] = req.get('amount', row['amount'])
            row['date'] = req.get('date', row.get('date', f"{row.get('month')}-01"))
            break
            
    if old_row:
        append_to_backup(old_row)
        
    write_csv(DATA_FILE, ['id', 'type', 'categoryId', 'detail', 'month', 'amount', 'date'], data)
    return jsonify({'status': 'success'})

@app.route('/api/data/<rec_id>', methods=['DELETE'])
def delete_data(rec_id):
    data = read_csv(DATA_FILE)
    old_row = None
    new_data = []
    for row in data:
        if row['id'] == rec_id:
            old_row = row
        else:
            new_data.append(row)
            
    if old_row:
        append_to_backup(old_row)
        
    write_csv(DATA_FILE, ['id', 'type', 'categoryId', 'detail', 'month', 'amount', 'date'], new_data)
    return jsonify({'status': 'success'})

# --- Bank Balance API ---
BANK_BALANCE_FILE = 'bank_balance.json'

@app.route('/api/bank-balance', methods=['GET'])
def get_bank_balance():
    if not os.path.exists(BANK_BALANCE_FILE):
        return jsonify([])
    with open(BANK_BALANCE_FILE, 'r', encoding='utf-8') as f:
        return jsonify(json.load(f))

@app.route('/api/bank-balance', methods=['POST'])
def update_bank_balance():
    req = request.json
    new_entry = {
        'balance': int(req.get('balance', 0)),
        'updated_at': datetime.now().strftime('%Y-%m-%d')
    }
    
    history = []
    if os.path.exists(BANK_BALANCE_FILE):
        with open(BANK_BALANCE_FILE, 'r', encoding='utf-8') as f:
            history = json.load(f)
            if not isinstance(history, list): history = [history]
            
    history.append(new_entry)
    with open(BANK_BALANCE_FILE, 'w', encoding='utf-8') as f:
        json.dump(history, f)
    return jsonify({'status': 'success'})

# --- Stock Balance API ---
STOCK_BALANCE_FILE = 'stock_balance.json'

@app.route('/api/stock-balance', methods=['GET'])
def get_stock_balance():
    if not os.path.exists(STOCK_BALANCE_FILE):
        return jsonify([])
    with open(STOCK_BALANCE_FILE, 'r', encoding='utf-8') as f:
        return jsonify(json.load(f))

@app.route('/api/stock-balance', methods=['POST'])
def update_stock_balance():
    req = request.json
    new_entry = {
        'balance': int(req.get('balance', 0)),
        'updated_at': datetime.now().strftime('%Y-%m-%d')
    }
    
    history = []
    if os.path.exists(STOCK_BALANCE_FILE):
        with open(STOCK_BALANCE_FILE, 'r', encoding='utf-8') as f:
            history = json.load(f)
            if not isinstance(history, list): history = [history]
            
    history.append(new_entry)
    with open(STOCK_BALANCE_FILE, 'w', encoding='utf-8') as f:
        json.dump(history, f)
    return jsonify({'status': 'success'})

if __name__ == '__main__':
    app.run(debug=True, port=5000)
